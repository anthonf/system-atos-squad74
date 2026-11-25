using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Logging.Abstractions;
using OptionsFactory = Microsoft.Extensions.Options.Options;
using SupportAtos.Application.Abstractions;
using SupportAtos.Application.DTOs;
using SupportAtos.Application.Exceptions;
using SupportAtos.Application.Options;
using SupportAtos.Application.Ports;
using SupportAtos.Application.Tests.Fakes;
using SupportAtos.Application.UseCases;
using SupportAtos.Domain.Entities;
using SupportAtos.Domain.Enums;

namespace SupportAtos.Application.Tests.Anexos;

public class AdicionarAnexosUseCaseTests
{
    private static readonly byte[] CabecalhoPng = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A];

    private sealed class Contexto
    {
        public required AnexosSettings Settings { get; init; }
        public required FakeChamadoRepository Chamados { get; init; }
        public required FakeAnexoRepository Anexos { get; init; }
        public required FakeLogAuditoriaRepository Logs { get; init; }
        public required FakeArmazenamentoArquivos Armazenamento { get; init; }
        public required FakeAntivirusScanner Antivirus { get; init; }
        public required FakeAnexosUnitOfWork Unidade { get; init; }
        public required IMemoryCache Cache { get; init; }
        public required AdicionarAnexosUseCase UseCase { get; init; }
        public required Chamado Chamado { get; init; }
        public required Interacao Interacao { get; init; }
    }

    private static Contexto CriarContexto(
        PapelUsuario papel = PapelUsuario.Cliente,
        int grupoChamado = 1,
        int grupoUsuario = 1,
        int usuarioId = 10,
        Func<Stream, CancellationToken, Task>? aoEscanear = null)
    {
        var settings = new AnexosSettings();
        var sla = SlaCategoria.Criar("Portal", "Login", Prioridade.Alta, 1, 4);
        sla.SetIdForTest(1);
        var chamado = Chamado.Criar("SA-000000001", usuarioId, grupoChamado, sla, "Portal", "Login", "Título", "descrição");
        chamado.SetIdForTest(100);
        if (papel == PapelUsuario.Agente)
        {
            chamado.AtribuirAgente(usuarioId, DateTime.UtcNow);
        }
        var interacao = chamado.AdicionarInteracao(usuarioId, TipoInteracao.Publica, "Mensagem inicial", DateTime.UtcNow, respostaPublicaEquipeSla: false);
        interacao.SetIdForTest(200);

        var chamados = new FakeChamadoRepository();
        chamados.AddAsync(chamado).GetAwaiter().GetResult();
        var anexos = new FakeAnexoRepository();
        var logs = new FakeLogAuditoriaRepository();
        var armazenamento = new FakeArmazenamentoArquivos();
        var antivirus = new FakeAntivirusScanner(aoEscanear);
        var unidade = new FakeAnexosUnitOfWork();
        var cache = new MemoryCache(new MemoryCacheOptions());
        var usuario = new PortalUserContext(
            usuarioId, grupoUsuario, "u", "g", "u@atos.com", "Usuário", "Grupo", papel);

        var useCase = new AdicionarAnexosUseCase(
            new FakeCurrentUser { Usuario = usuario },
            chamados,
            anexos,
            logs,
            armazenamento,
            antivirus,
            unidade,
            OptionsFactory.Create(settings),
            NullLogger<AdicionarAnexosUseCase>.Instance,
            cache);

        return new Contexto
        {
            Settings = settings,
            Chamados = chamados,
            Anexos = anexos,
            Logs = logs,
            Armazenamento = armazenamento,
            Antivirus = antivirus,
            Unidade = unidade,
            Cache = cache,
            UseCase = useCase,
            Chamado = chamado,
            Interacao = interacao
        };
    }

    private static byte[] ConteudoPng(int bytesAdicionais = 16)
        => [.. CabecalhoPng, .. Enumerable.Repeat((byte)0x42, bytesAdicionais)];

    private static ArquivoUpload Arquivo(string nome, byte[] conteudo, long? tamanhoDeclarado = null)
        => new(nome, "application/octet-stream", tamanhoDeclarado ?? conteudo.Length,
            () => new MemoryStream(conteudo));

    private static Task<IReadOnlyList<AnexoDto>> Enviar(Contexto ctx, params ArquivoUpload[] arquivos)
        => ctx.UseCase.Handle(ctx.Chamado.CodigoPublico, arquivos, null);

    [Fact]
    public async Task ClienteDeOutroGrupo_DeveRetornarNotFound()
    {
        var ctx = CriarContexto(grupoChamado: 1, grupoUsuario: 2);
        await Assert.ThrowsAsync<NotFoundException>(() => Enviar(ctx, Arquivo("a.png", ConteudoPng())));
        Assert.Empty(ctx.Armazenamento.Arquivos);
    }

    [Fact]
    public async Task AgenteDeOutroChamado_NaoPodeAnexar()
    {
        var ctx = CriarContexto(papel: PapelUsuario.Agente, usuarioId: 99);
        ctx.Chamado.AtribuirAgente(123, DateTime.UtcNow);

        await Assert.ThrowsAsync<NotFoundException>(() => Enviar(ctx, Arquivo("a.png", ConteudoPng())));
        Assert.Empty(ctx.Armazenamento.Arquivos);
    }

    [Fact]
    public async Task ChamadoFechado_DeveRejeitarAnexo()
    {
        var ctx = CriarContexto();
        ctx.Chamado.MudarStatus(StatusChamado.Fechado, DateTime.UtcNow);

        await Assert.ThrowsAsync<ValidationException>(() => Enviar(ctx, Arquivo("a.png", ConteudoPng())));
    }

    [Fact]
    public async Task ClienteNaoPodeAnexarEmNotaInterna()
    {
        var ctx = CriarContexto();
        var nota = ctx.Chamado.AdicionarInteracao(10, TipoInteracao.NotaInterna, "Nota", DateTime.UtcNow.AddMinutes(1), respostaPublicaEquipeSla: false);
        nota.SetIdForTest(201);

        await Assert.ThrowsAsync<ForbiddenException>(() => ctx.UseCase.Handle(
            ctx.Chamado.CodigoPublico, [Arquivo("a.png", ConteudoPng())], nota.Id));
    }

    [Fact]
    public async Task InteracaoDeOutroChamado_DeveRetornarValidacao()
    {
        var ctx = CriarContexto();
        await Assert.ThrowsAsync<ValidationException>(() => ctx.UseCase.Handle(
            ctx.Chamado.CodigoPublico, [Arquivo("a.png", ConteudoPng())], 999));
    }

    [Fact]
    public async Task InteracaoDeOutroAutor_DeveRetornarForbidden()
    {
        var ctx = CriarContexto();
        var alheia = ctx.Chamado.AdicionarInteracao(999, TipoInteracao.Publica, "Outra", DateTime.UtcNow.AddMinutes(1), respostaPublicaEquipeSla: false);
        alheia.SetIdForTest(202);

        await Assert.ThrowsAsync<ForbiddenException>(() => ctx.UseCase.Handle(
            ctx.Chamado.CodigoPublico, [Arquivo("a.png", ConteudoPng())], alheia.Id));
    }

    [Fact]
    public async Task QuantidadeAcimaDoLimite_DeveRejeitar()
    {
        var ctx = CriarContexto();
        var arquivos = Enumerable.Range(0, ctx.Settings.MaxArquivosPorEnvio + 1)
            .Select(i => Arquivo($"a{i}.png", ConteudoPng())).ToArray();

        await Assert.ThrowsAsync<ValidationException>(() => Enviar(ctx, arquivos));
        Assert.Empty(ctx.Armazenamento.Arquivos);
    }

    [Fact]
    public async Task TamanhoRealAcimaDoLimite_DeveRejeitar()
    {
        var ctx = CriarContexto();
        var conteudo = new byte[CabecalhoPng.Length + (int)ctx.Settings.MaxTamanhoArquivoBytes + 1];
        CabecalhoPng.CopyTo(conteudo, 0);

        await Assert.ThrowsAsync<PayloadTooLargeException>(() =>
            Enviar(ctx, Arquivo("grande.png", conteudo, tamanhoDeclarado: 1)));
        Assert.Empty(ctx.Armazenamento.Arquivos);
    }

    [Fact]
    public async Task TotalDeclaradoAcimaDoLimite_DeveRejeitar()
    {
        var ctx = CriarContexto();
        var um = Arquivo("a.png", ConteudoPng(), ctx.Settings.MaxTamanhoTotalPorEnvioBytes);
        var dois = Arquivo("b.png", ConteudoPng(), ctx.Settings.MaxTamanhoTotalPorEnvioBytes);

        await Assert.ThrowsAsync<PayloadTooLargeException>(() => Enviar(ctx, um, dois));
        Assert.Empty(ctx.Armazenamento.Arquivos);
    }

    [Fact]
    public async Task QuotaPorChamado_DeveRejeitar()
    {
        var ctx = CriarContexto();
        for (var i = 0; i < ctx.Settings.MaxAnexosPorChamado; i++)
        {
            var existente = Anexo.Criar(ctx.Interacao, $"antigo{i}.png", $"2026/01/{i}", 1, "image/png", new string('0', 64), DateTime.UtcNow);
            ctx.Interacao.Anexos.Add(existente);
            await ctx.Anexos.AddEmLoteAsync([existente]);
        }

        await Assert.ThrowsAsync<ValidationException>(() => Enviar(ctx, Arquivo("novo.png", ConteudoPng())));
    }

    [Fact]
    public async Task FalhaNoSegundoArquivo_DeveRemoverPrimeiroDoArmazenamento()
    {
        var ctx = CriarContexto();
        var grande = ConteudoPng((int)ctx.Settings.MaxTamanhoArquivoBytes + 1);

        await Assert.ThrowsAsync<PayloadTooLargeException>(() => Enviar(ctx,
            Arquivo("primeiro.png", ConteudoPng()),
            Arquivo("segundo.png", grande, tamanhoDeclarado: 1)));

        Assert.Empty(ctx.Armazenamento.Arquivos);
    }

    [Fact]
    public async Task FalhaNoSaveChanges_DeveRemoverArquivosGravados()
    {
        var ctx = CriarContexto();
        ctx.Unidade.AoSalvar = _ => throw new InvalidOperationException("falha simulada no banco");

        await Assert.ThrowsAsync<InvalidOperationException>(() => Enviar(ctx, Arquivo("a.png", ConteudoPng())));

        Assert.Empty(ctx.Armazenamento.Arquivos);
    }

    [Fact]
    public async Task Sucesso_DeveGravarHashMimeTamanhoRealEAuditoria()
    {
        var ctx = CriarContexto(papel: PapelUsuario.Agente, usuarioId: 99);
        var conteudo = ConteudoPng(32);
        var esperado = Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(conteudo));

        var anexos = await Enviar(ctx, Arquivo("relatorio.PNG", conteudo, tamanhoDeclarado: 1));

        var anexo = Assert.Single(anexos);
        Assert.Equal(ctx.Interacao.Id, anexo.InteracaoId);
        Assert.Equal("relatorio.PNG", anexo.NomeArquivo);
        Assert.Equal("image/png", anexo.TipoMime);
        Assert.Equal(conteudo.Length, anexo.TamanhoBytes);
        Assert.Single(ctx.Armazenamento.Arquivos);
        Assert.Single(ctx.Anexos.Anexos);
        Assert.Equal(esperado, ctx.Anexos.Anexos[0].Sha256);
        Assert.Single(ctx.Logs.Logs);
        Assert.Equal("AnexoAdicionado", ctx.Logs.Logs[0].Acao);
        Assert.Equal("anexo", ctx.Logs.Logs[0].CampoAlterado);
        Assert.Equal("relatorio.PNG", ctx.Logs.Logs[0].ValorNovo);
        Assert.Equal(99, ctx.Logs.Logs[0].UsuarioId);
        Assert.Equal(1, ctx.Antivirus.Chamadas);
    }

    [Fact]
    public async Task AntivirusQueRejeita_DeveLimparArquivos()
    {
        var ctx = CriarContexto(aoEscanear: (_, _) => throw new InvalidOperationException("vírus detectado"));

        await Assert.ThrowsAsync<InvalidOperationException>(() => Enviar(ctx, Arquivo("a.png", ConteudoPng())));

        Assert.Empty(ctx.Armazenamento.Arquivos);
    }

    [Fact]
    public async Task EnviosConcorrentesParaOMesmoChamado_DevemRespeitarLimitePorChamado()
    {
        var ctx = CriarContexto();
        var limite = ctx.Settings.MaxAnexosPorChamado;

        // Pré-anexa até ficar a 2 arquivos do limite por chamado.
        var existente = limite - 2;
        for (var i = 0; i < existente; i++)
        {
            var anexo = Anexo.Criar(ctx.Interacao, $"antigo{i}.png", $"2026/01/{i}", 1, "image/png", new string('0', 64), DateTime.UtcNow);
            ctx.Interacao.Anexos.Add(anexo);
            await ctx.Anexos.AddEmLoteAsync([anexo]);
        }

        static async Task<int> Executar(Task<IReadOnlyList<AnexoDto>> tarefa)
        {
            try
            {
                var resultado = await tarefa;
                return resultado.Count;
            }
            catch
            {
                return 0;
            }
        }

        var arquivo = (string nome) => Arquivo(nome, ConteudoPng());
        var resultadoA = Executar(Enviar(ctx, arquivo("a.png"), arquivo("b.png")));
        var resultadoB = Executar(Enviar(ctx, arquivo("c.png"), arquivo("d.png")));

        await Task.WhenAll(resultadoA, resultadoB);

        // Apenas um dos envios concorrentes deve ser aceito, preservando o limite por chamado.
        var aceitos = resultadoA.Result + resultadoB.Result;
        Assert.Equal(2, aceitos);
        Assert.Equal(limite, ctx.Anexos.Anexos.Count);
        Assert.Equal(2, ctx.Armazenamento.Arquivos.Count);
    }
}
