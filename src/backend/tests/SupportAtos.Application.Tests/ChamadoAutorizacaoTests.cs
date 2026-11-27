using SupportAtos.Application.DTOs;
using SupportAtos.Application.Exceptions;
using SupportAtos.Application.Ports;
using SupportAtos.Application.Tests.Fakes;
using SupportAtos.Application.UseCases;
using SupportAtos.Domain.Entities;
using SupportAtos.Domain.Enums;

namespace SupportAtos.Application.Tests;

/// <summary>
/// Isolamento de chamados por responsável: agentes só acessam a própria fila,
/// gestores acessam tudo e clientes permanecem restritos ao grupo empresarial.
/// </summary>
public class ChamadoAutorizacaoTests
{
    private const int AgenteA = 2;
    private const int AgenteB = 3;
    private const int Gestor = 9;
    private const int GrupoA = 1;
    private const int GrupoB = 2;

    private static Chamado NovoChamado(
        int id,
        int? agenteId = null,
        int grupoEmpresaId = GrupoA,
        StatusChamado status = StatusChamado.Aberto)
    {
        var chamado = Chamado.Criar(
            $"SA-{id}",
            1,
            grupoEmpresaId,
            SlaCategoria.Criar("Portal", "Login", Prioridade.Alta, 1, 4),
            "Portal",
            "Login",
            $"Chamado {id}");

        chamado.SetIdForTest(id);

        if (agenteId.HasValue)
        {
            chamado.AtribuirAgente(agenteId, DateTime.UtcNow);
        }

        if (status != StatusChamado.Aberto)
        {
            chamado.MudarStatus(status, DateTime.UtcNow);
        }

        return chamado;
    }

    private static FakeCurrentUser Contexto(PapelUsuario papel, int usuarioId, int? grupo = GrupoA)
        => new()
        {
            Usuario = FakeCurrentUser.ContextoPadrao with
            {
                Papel = papel,
                UsuarioIdInterno = usuarioId,
                GrupoEmpresaIdInterno = grupo
            }
        };

    private static async Task<FakeChamadoRepository> RepositorioAsync(params Chamado[] chamados)
    {
        var repositorio = new FakeChamadoRepository();
        foreach (var chamado in chamados)
        {
            await repositorio.AddAsync(chamado);
        }

        return repositorio;
    }

    [Fact]
    public async Task Listar_Agente_VeSomenteChamadosAtribuidosAEle()
    {
        var repositorio = await RepositorioAsync(
            NovoChamado(1, AgenteA),
            NovoChamado(2, AgenteB),
            NovoChamado(3));

        var useCase = new ListarChamadosUseCase(Contexto(PapelUsuario.Agente, AgenteA), repositorio);

        var lista = await useCase.Handle(new FilaChamadosQuery());

        Assert.Equal(new[] { 1 }, lista.Select(c => c.Id));
    }

    [Fact]
    public async Task Listar_Agente_NaoAmpliaEscopoComFiltroDeOutroAgenteOuSemAgente()
    {
        var repositorio = await RepositorioAsync(
            NovoChamado(1, AgenteA),
            NovoChamado(2, AgenteB),
            NovoChamado(3));

        var useCase = new ListarChamadosUseCase(Contexto(PapelUsuario.Agente, AgenteA), repositorio);

        var porOutroAgente = await useCase.Handle(new FilaChamadosQuery(AgenteId: AgenteB));
        var semAgente = await useCase.Handle(new FilaChamadosQuery(SemAgente: true));

        Assert.Equal(new[] { 1 }, porOutroAgente.Select(c => c.Id));
        Assert.Equal(new[] { 1 }, semAgente.Select(c => c.Id));
    }

    [Fact]
    public async Task Listar_Agente_NaoRetornaChamadosSemResponsavel()
    {
        var repositorio = await RepositorioAsync(NovoChamado(1));

        var useCase = new ListarChamadosUseCase(Contexto(PapelUsuario.Agente, AgenteA), repositorio);

        Assert.Empty(await useCase.Handle(new FilaChamadosQuery()));
    }

    [Theory]
    [InlineData(PapelUsuario.Admin)]
    [InlineData(PapelUsuario.Supervisor)]
    public async Task Listar_AdminESupervisor_VeemTodosOsChamados(PapelUsuario papel)
    {
        var repositorio = await RepositorioAsync(
            NovoChamado(1, AgenteA),
            NovoChamado(2, AgenteB),
            NovoChamado(3));

        var useCase = new ListarChamadosUseCase(Contexto(papel, Gestor), repositorio);

        var lista = await useCase.Handle(new FilaChamadosQuery());

        Assert.Equal(new[] { 1, 2, 3 }, lista.Select(c => c.Id).OrderBy(id => id));
    }

    [Fact]
    public async Task Listar_Cliente_MantemIsolamentoPorGrupoMesmoComFiltroDeOutroGrupo()
    {
        var repositorio = await RepositorioAsync(
            NovoChamado(1, AgenteA, GrupoA),
            NovoChamado(2, AgenteB, GrupoB));

        var useCase = new ListarChamadosUseCase(
            Contexto(PapelUsuario.Cliente, 1, GrupoA), repositorio);

        var lista = await useCase.Handle(new FilaChamadosQuery(GrupoEmpresaId: GrupoB));

        Assert.Equal(new[] { 1 }, lista.Select(c => c.Id));
    }

    [Fact]
    public async Task Consultar_Agente_VeOProprioChamado()
    {
        var repositorio = await RepositorioAsync(NovoChamado(1, AgenteA));

        var useCase = new ConsultarChamadoUseCase(
            repositorio, Contexto(PapelUsuario.Agente, AgenteA));

        var detalhe = await useCase.Handle("SA-1");

        Assert.Equal(1, detalhe.Chamado.Id);
    }

    [Theory]
    [InlineData(AgenteB)]
    [InlineData(null)]
    public async Task Consultar_Agente_NaoAcessaChamadoDeOutroOuSemResponsavel(int? agenteId)
    {
        var repositorio = await RepositorioAsync(NovoChamado(1, agenteId));

        var useCase = new ConsultarChamadoUseCase(
            repositorio, Contexto(PapelUsuario.Agente, AgenteA));

        await Assert.ThrowsAsync<NotFoundException>(() => useCase.Handle("SA-1"));
    }

    [Fact]
    public async Task Responder_Agente_NaoInterageComChamadoDeOutro()
    {
        var chamado = NovoChamado(1, AgenteB);
        var repositorio = await RepositorioAsync(chamado);
        var useCase = new ResponderChamadoUseCase(
            Contexto(PapelUsuario.Agente, AgenteA),
            repositorio,
            new FakeUnitOfWork(),
            new Webhook());

        await Assert.ThrowsAsync<NotFoundException>(() =>
            useCase.Handle("SA-1", new ResponderChamadoInput("Tentativa indevida")));

        Assert.Empty(chamado.Interacoes);
    }

    [Fact]
    public async Task MudarStatus_Agente_NaoAlteraChamadoDeOutro()
    {
        var chamado = NovoChamado(1, AgenteB);
        var repositorio = await RepositorioAsync(chamado);
        var useCase = new MudarStatusChamadoUseCase(
            Contexto(PapelUsuario.Agente, AgenteA),
            repositorio,
            new FakeUnitOfWork(),
            new Webhook());

        await Assert.ThrowsAsync<NotFoundException>(() =>
            useCase.Handle("SA-1", new MudarStatusInput(StatusChamado.Resolvido)));

        Assert.Equal(StatusChamado.Aberto, chamado.Status);
        Assert.DoesNotContain(chamado.LogsAuditoria, l => l.Acao == "StatusAlterado");
    }

    [Fact]
    public async Task BaixarAnexo_Agente_NaoAcessaAnexoDeChamadoDeOutro()
    {
        var chamado = NovoChamado(1, AgenteB);
        var interacao = chamado.AdicionarInteracao(
            1, TipoInteracao.Publica, "Mensagem", DateTime.UtcNow, respostaPublicaEquipeSla: false);
        interacao.SetIdForTest(10);

        var anexo = Anexo.Criar(
            interacao, "arquivo.png", "2026/01/chave", 4, "image/png", new string('0', 64), DateTime.UtcNow);
        anexo.SetIdForTest(20);
        anexo.SetForTest(nameof(Anexo.Interacao), interacao);

        var repositorio = await RepositorioAsync(chamado);
        var anexos = new FakeAnexoRepository();
        await anexos.AddEmLoteAsync([anexo]);
        var armazenamento = new FakeArmazenamentoArquivos();
        await armazenamento.SalvarAsync(new MemoryStream([1, 2, 3, 4]), "2026/01/chave");

        var useCase = new BaixarAnexoUseCase(
            Contexto(PapelUsuario.Agente, AgenteA), repositorio, anexos, armazenamento);

        await Assert.ThrowsAsync<NotFoundException>(() => useCase.Handle("SA-1", anexo.Id));
    }

    [Fact]
    public async Task Atribuicao_RefleteImediatamenteNasConsultas()
    {
        var chamado = NovoChamado(1, AgenteA);
        var repositorio = await RepositorioAsync(chamado);

        var usuarios = new FakeUsuarioRepository();
        var agenteA = Usuario.Criar("Agente A", "agente-a@atos.com", GrupoA, PapelUsuario.Agente);
        agenteA.SetIdForTest(AgenteA);
        await usuarios.AddAsync(agenteA);
        var agenteB = Usuario.Criar("Agente B", "agente-b@atos.com", GrupoA, PapelUsuario.Agente);
        agenteB.SetIdForTest(AgenteB);
        await usuarios.AddAsync(agenteB);

        var consultaA = new ConsultarChamadoUseCase(
            repositorio, Contexto(PapelUsuario.Agente, AgenteA));
        var consultaB = new ConsultarChamadoUseCase(
            repositorio, Contexto(PapelUsuario.Agente, AgenteB));
        var atribuir = new AtribuirAgenteUseCase(
            Contexto(PapelUsuario.Supervisor, Gestor), repositorio, usuarios, new FakeDistribuicaoRepository(repositorio));

        await consultaA.Handle("SA-1");
        await Assert.ThrowsAsync<NotFoundException>(() => consultaB.Handle("SA-1"));

        await atribuir.Handle("SA-1", new AtribuirAgenteInput(AgenteId: AgenteB));

        await Assert.ThrowsAsync<NotFoundException>(() => consultaA.Handle("SA-1"));
        await consultaB.Handle("SA-1");

        await atribuir.Handle("SA-1", new AtribuirAgenteInput(Desatribuir: true));

        await Assert.ThrowsAsync<NotFoundException>(() => consultaA.Handle("SA-1"));
        await Assert.ThrowsAsync<NotFoundException>(() => consultaB.Handle("SA-1"));
    }

    private sealed class Webhook : IWebhookDispatcher
    {
        public Task EnviarAsync(WebhookEvent evento, CancellationToken cancellationToken = default)
            => Task.CompletedTask;
    }
}
