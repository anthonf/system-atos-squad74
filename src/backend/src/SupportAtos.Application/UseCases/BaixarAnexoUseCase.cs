using SupportAtos.Application.Abstractions;
using SupportAtos.Application.Exceptions;
using SupportAtos.Application.Ports;
using SupportAtos.Domain.Enums;

namespace SupportAtos.Application.UseCases;

public class BaixarAnexoUseCase
{
    private readonly ICurrentUser _currentUser;
    private readonly IChamadoRepository _chamadoRepository;
    private readonly IAnexoRepository _anexoRepository;
    private readonly IArmazenamentoArquivos _armazenamento;

    public BaixarAnexoUseCase(
        ICurrentUser currentUser,
        IChamadoRepository chamadoRepository,
        IAnexoRepository anexoRepository,
        IArmazenamentoArquivos armazenamento)
    {
        _currentUser = currentUser;
        _chamadoRepository = chamadoRepository;
        _anexoRepository = anexoRepository;
        _armazenamento = armazenamento;
    }

    public async Task<(Stream Stream, string NomeArquivo, string TipoMime)> Handle(
        string codigoPublico,
        int anexoId,
        CancellationToken cancellationToken = default)
    {
        var usuario = _currentUser.UsuarioAtual;
        var chamado = await _chamadoRepository.GetByCodigoPublicoAsync(codigoPublico, cancellationToken)
            ?? throw new NotFoundException($"Chamado '{codigoPublico}' não encontrado.");

        if (usuario.Papel == PapelUsuario.Cliente && chamado.GrupoEmpresaId != usuario.GrupoEmpresaIdInterno)
        {
            throw new NotFoundException($"Anexo '{anexoId}' não encontrado.");
        }

        var anexo = await _anexoRepository.ObterAsync(anexoId, chamado.Id, cancellationToken)
            ?? throw new NotFoundException($"Anexo '{anexoId}' não encontrado.");

        if (usuario.Papel == PapelUsuario.Cliente && anexo.Interacao?.Tipo == TipoInteracao.NotaInterna)
        {
            throw new NotFoundException($"Anexo '{anexoId}' não encontrado.");
        }

        var stream = await _armazenamento.AbrirLeituraAsync(anexo.CaminhoArmazenamento, cancellationToken);
        return (stream, anexo.NomeArquivo, anexo.TipoMime);
    }
}
