using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using SupportAtos.Application.Abstractions;
using SupportAtos.Application.DTOs;
using SupportAtos.Application.Exceptions;
using SupportAtos.Application.Mappings;
using SupportAtos.Application.Options;
using SupportAtos.Application.Ports;
using SupportAtos.Application.Validation;
using SupportAtos.Domain.Entities;
using SupportAtos.Domain.Enums;

namespace SupportAtos.Application.UseCases;

public class AdicionarAnexosUseCase
{
    private readonly ICurrentUser _currentUser;
    private readonly IChamadoRepository _chamadoRepository;
    private readonly IAnexoRepository _anexoRepository;
    private readonly ILogAuditoriaRepository _logAuditoriaRepository;
    private readonly IArmazenamentoArquivos _armazenamento;
    private readonly IAntivirusScanner _antivirus;
    private readonly IUnitOfWork _unitOfWork;
    private readonly AnexosSettings _settings;
    private readonly ILogger<AdicionarAnexosUseCase> _logger;

    public AdicionarAnexosUseCase(
        ICurrentUser currentUser,
        IChamadoRepository chamadoRepository,
        IAnexoRepository anexoRepository,
        ILogAuditoriaRepository logAuditoriaRepository,
        IArmazenamentoArquivos armazenamento,
        IAntivirusScanner antivirus,
        IUnitOfWork unitOfWork,
        IOptions<AnexosSettings> settings,
        ILogger<AdicionarAnexosUseCase> logger)
    {
        _currentUser = currentUser;
        _chamadoRepository = chamadoRepository;
        _anexoRepository = anexoRepository;
        _logAuditoriaRepository = logAuditoriaRepository;
        _armazenamento = armazenamento;
        _antivirus = antivirus;
        _unitOfWork = unitOfWork;
        _settings = settings.Value;
        _logger = logger;
    }

    public async Task<IReadOnlyList<AnexoDto>> Handle(
        string codigoPublico,
        IReadOnlyList<ArquivoUpload> arquivos,
        int? interacaoId,
        CancellationToken cancellationToken = default)
    {
        var usuario = _currentUser.UsuarioAtual;
        var chamado = await _chamadoRepository.GetByCodigoPublicoComHistoricoAsync(codigoPublico, cancellationToken)
            ?? throw new NotFoundException($"Chamado '{codigoPublico}' não encontrado.");

        if (usuario.Papel == PapelUsuario.Cliente && chamado.GrupoEmpresaId != usuario.GrupoEmpresaIdInterno)
        {
            throw new NotFoundException($"Chamado '{codigoPublico}' não encontrado.");
        }

        if (chamado.Status == StatusChamado.Fechado)
        {
            throw new ValidationException("Chamados fechados não aceitam anexos. Reabra o chamado primeiro.");
        }

        if (arquivos is null || arquivos.Count == 0 || arquivos.Count > _settings.MaxArquivosPorEnvio)
        {
            throw new ValidationException(
                $"Informe de 1 a {_settings.MaxArquivosPorEnvio} arquivos por envio.");
        }

        var interacao = SelecionarInteracao(chamado, interacaoId, usuario);
        var anexosAtuais = chamado.Interacoes.SelectMany(i => i.Anexos).ToList();
        var bytesAtuais = anexosAtuais.Sum(a => (long)a.TamanhoBytes);

        if (anexosAtuais.Count + arquivos.Count > _settings.MaxAnexosPorChamado)
        {
            throw new ValidationException("O limite de anexos por chamado foi atingido.");
        }

        var totalDeclarado = arquivos.Sum(a => a.Tamanho);
        if (totalDeclarado > _settings.MaxTamanhoTotalPorEnvioBytes
            || bytesAtuais + totalDeclarado > _settings.MaxTamanhoTotalPorChamadoBytes)
        {
            throw new PayloadTooLargeException("O tamanho total dos arquivos excede o limite permitido.");
        }

        var validados = new List<(ArquivoUpload Arquivo, ArquivoAnexoValidado Validado)>();
        foreach (var arquivo in arquivos)
        {
            await using var cabecalho = arquivo.AbrirLeitura()
                ?? throw new ValidationException("Não foi possível ler o arquivo enviado.");
            var validado = await ValidadorArquivoAnexo.ValidarAsync(
                arquivo.NomeArquivo, cabecalho, _settings.ExtensoesPermitidas, cancellationToken);
            validados.Add((arquivo, validado));
        }

        var chavesGravadas = new List<string>();
        var criados = new List<Anexo>();
        try
        {
            long totalReal = 0;
            foreach (var (arquivo, validado) in validados)
            {
                var chave = $"{DateTime.UtcNow:yyyy}/{DateTime.UtcNow:MM}/{Guid.NewGuid():N}";
                using var hash = new HashCalculator();
                await using (var origem = arquivo.AbrirLeitura()
                    ?? throw new ValidationException("Não foi possível ler o arquivo enviado."))
                {
                    await using var medido = new StreamUploadMedido(
                        origem, _settings.MaxTamanhoArquivoBytes, hash);
                    await _armazenamento.SalvarAsync(medido, chave, cancellationToken);

                    if (medido.Tamanho == 0)
                    {
                        throw new ValidationException("Arquivos vazios não podem ser anexados.");
                    }

                    totalReal += medido.Tamanho;
                    if (totalReal > _settings.MaxTamanhoTotalPorEnvioBytes
                        || bytesAtuais + totalReal > _settings.MaxTamanhoTotalPorChamadoBytes)
                    {
                        throw new PayloadTooLargeException("O tamanho total dos arquivos excede o limite permitido.");
                    }
                }

                chavesGravadas.Add(chave);

                await using (var conteudo = await _armazenamento.AbrirLeituraAsync(chave, cancellationToken))
                {
                    await _antivirus.EscanearAsync(conteudo, cancellationToken);
                }

                criados.Add(interacao.AdicionarAnexo(
                    validado.NomeArquivo,
                    chave,
                    (int)hash.Tamanho,
                    validado.TipoMime,
                    hash.ObterSha256(),
                    DateTime.UtcNow));
            }

            await _anexoRepository.AddEmLoteAsync(criados, cancellationToken);

            foreach (var anexo in criados)
            {
                await _logAuditoriaRepository.AddAsync(LogAuditoria.Registrar(
                    chamado.Id,
                    usuario.UsuarioIdInterno,
                    "AnexoAdicionado",
                    "anexo",
                    valorNovo: anexo.NomeArquivo), cancellationToken);
            }

            await _unitOfWork.SaveChangesAsync(cancellationToken);
        }
        catch (Exception)
        {
            foreach (var chave in chavesGravadas)
            {
                try
                {
                    await _armazenamento.ExcluirAsync(chave, CancellationToken.None);
                }
                catch (Exception)
                {
                    _logger.LogWarning("Falha ao remover arquivo órfão de anexo após erro no upload.");
                }
            }

            throw;
        }

        return criados.Select(DtoMapper.ToDto).ToList();
    }

    private static Interacao SelecionarInteracao(Chamado chamado, int? interacaoId, PortalUserContext usuario)
    {
        var interacoes = chamado.Interacoes.OrderBy(i => i.CriadoEm).ThenBy(i => i.Id).ToList();
        var alvo = interacaoId.HasValue
            ? interacoes.FirstOrDefault(i => i.Id == interacaoId.Value)
            : interacoes.FirstOrDefault();

        if (alvo is null)
        {
            throw new ValidationException("Informe a interação à qual o anexo pertence.");
        }

        if (alvo.Tipo == TipoInteracao.NotaInterna && usuario.Papel == PapelUsuario.Cliente)
        {
            throw new ForbiddenException("Clientes não podem anexar arquivos a notas internas.");
        }

        if (usuario.Papel == PapelUsuario.Cliente && alvo.UsuarioId != usuario.UsuarioIdInterno)
        {
            throw new ForbiddenException("A interação informada não pertence ao usuário atual.");
        }

        return alvo;
    }
}
