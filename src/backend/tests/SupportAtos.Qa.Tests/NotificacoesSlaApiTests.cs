using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
using SupportAtos.Application.DTOs;
using SupportAtos.Application.Services;
using SupportAtos.Domain.Entities;
using SupportAtos.Domain.Enums;
using SupportAtos.Infrastructure.Persistence;
using SupportAtos.Infrastructure.Repositories;

namespace SupportAtos.Qa.Tests;

[Collection("QA isolado")]
public sealed class NotificacoesSlaApiTests(QaPostgres postgres)
{
    private const string Rota = "/api/notificacoes/sla";
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { Converters = { new JsonStringEnumConverter() } };

    [Theory]
    [InlineData("ausente", 401)]
    [InlineData("automacao", 401)]
    [InlineData("portal", 401)]
    [InlineData("cliente", 403)]
    public async Task QuatroOperacoes_ExigemJwtDeEquipe(string auth, int esperado)
    {
        await using var cenario = await Criar();
        foreach (var (metodo, path) in new[] {
            (HttpMethod.Get, Rota), (HttpMethod.Get, Rota + "/nao-lidas/contagem"),
            (HttpMethod.Put, Rota + "/leituras"), (HttpMethod.Put, Rota + $"/{Guid.NewGuid()}/leitura") })
        {
            using var request = new HttpRequestMessage(metodo, path);
            if (auth == "automacao") cenario.App.AuthenticateAutomation(request);
            if (auth == "portal") cenario.App.Authenticate(request, false);
            if (auth == "cliente") cenario.App.Authenticate(request, true, PapelUsuario.Cliente);
            using var response = await cenario.Client.SendAsync(request);
            Assert.Equal(esperado, (int)response.StatusCode);
        }
        await using var db = cenario.Context();
        Assert.Equal(0, await db.EntregasAlertaSla.CountAsync(e => e.LidaEm != null));
    }

    [Theory]
    [InlineData(PapelUsuario.Agente, 2)]
    [InlineData(PapelUsuario.Supervisor, 6)]
    [InlineData(PapelUsuario.Admin, 2)]
    public async Task Isolamento_PapelNaoPermiteEscolherOutroDestinatario(PapelUsuario papel, int quantidade)
    {
        await using var cenario = await Criar();
        var pagina = await cenario.Listar(papel, "?destinatarioId=999&usuarioId=999&pagina=1&tamanho=1");
        Assert.Equal(quantidade, pagina.Total);
        Assert.Equal(quantidade, pagina.NaoLidas);
        var item = Assert.Single(pagina.Itens);
        await using var db = cenario.Context();
        var entrega = await db.EntregasAlertaSla.SingleAsync(e => e.Id == item.Id);
        Assert.Equal(cenario.Usuarios[papel], entrega.DestinatarioId);
        Assert.Equal(CanalAlertaSla.Painel, entrega.Canal);
        Assert.Equal(quantidade, (await cenario.Contar(papel)).NaoLidas);
        var alheia = await db.EntregasAlertaSla.FirstAsync(e => e.DestinatarioId != entrega.DestinatarioId && e.Canal == CanalAlertaSla.Painel);
        var email = await db.EntregasAlertaSla.FirstAsync(e => e.DestinatarioId == entrega.DestinatarioId && e.Canal == CanalAlertaSla.Email);
        foreach (var id in new[] { alheia.Id, email.Id, Guid.NewGuid() })
        {
            using var response = await cenario.Enviar(HttpMethod.Put, Rota + $"/{id}/leitura?destinatarioId={alheia.DestinatarioId}", papel);
            Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        }
        Assert.Equal(quantidade, (await cenario.Contar(papel)).NaoLidas);
    }

    [Fact]
    public async Task LeituraPersistente_IdempotenteConcorrenteESemEfeitoNoEmail()
    {
        await using var cenario = await Criar();
        var lista = await cenario.Listar();
        var id = lista.Itens[0].Id;
        await using var before = cenario.Context();
        var emailsAntes = JsonSerializer.Serialize(await before.EntregasAlertaSla.AsNoTracking().Where(e => e.Canal == CanalAlertaSla.Email).OrderBy(e => e.Id).ToListAsync());
        var tasks = Enumerable.Range(0, 8).Select(async _ =>
        {
            using var response = await cenario.Enviar(HttpMethod.Put, Rota + $"/{id}/leitura");
            Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        });
        await Task.WhenAll(tasks);
        var primeira = (await cenario.Listar()).Itens.Single(e => e.Id == id).LidaEm;
        Assert.NotNull(primeira);
        Assert.Equal(DateTimeKind.Utc, primeira.Value.Kind);
        using (var response = await cenario.Enviar(HttpMethod.Put, Rota + $"/{id}/leitura")) Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        Assert.Equal(primeira, (await cenario.Listar()).Itens.Single(e => e.Id == id).LidaEm);
        Assert.Equal(1, (await cenario.Contar()).NaoLidas);
        using (var response = await cenario.Enviar(HttpMethod.Put, Rota + "/leituras?destinatarioId=999")) Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        Assert.Equal(0, (await cenario.Contar()).NaoLidas);
        Assert.Equal(6, (await cenario.Contar(PapelUsuario.Supervisor)).NaoLidas);
        Assert.Equal(2, (await cenario.Contar(PapelUsuario.Admin)).NaoLidas);
        await using var after = cenario.Context();
        Assert.Equal(emailsAntes, JsonSerializer.Serialize(await after.EntregasAlertaSla.AsNoTracking().Where(e => e.Canal == CanalAlertaSla.Email).OrderBy(e => e.Id).ToListAsync()));
        Assert.All(await after.EntregasAlertaSla.Where(e => e.DestinatarioId == cenario.Usuarios[PapelUsuario.Agente]).ToListAsync(), e =>
        {
            Assert.Equal(StatusEntregaAlertaSla.Pendente, e.Status);
            Assert.Equal(0, e.Tentativas);
            Assert.Null(e.EnviadaEm);
        });
    }

    [Fact]
    public async Task HistoricoAposFechamento_ReaberturaCancelamentoEPaginacaoSemNotas()
    {
        await using var cenario = await Criar();
        await using (var db = cenario.Context())
        {
            foreach (var c in await db.Chamados.ToListAsync())
            {
                c.MudarStatus(StatusChamado.Resolvido, c.SlaPrazo, cenario.Usuarios[PapelUsuario.Admin]);
                c.MudarStatus(StatusChamado.Fechado, c.SlaPrazo.AddSeconds(1), cenario.Usuarios[PapelUsuario.Admin]);
                c.MudarStatus(StatusChamado.Aberto, c.SlaPrazo.AddSeconds(2), cenario.Usuarios[PapelUsuario.Admin]);
                c.MudarStatus(StatusChamado.Fechado, c.SlaPrazo.AddSeconds(3), cenario.Usuarios[PapelUsuario.Admin]);
            }
            await db.SaveChangesAsync();
            await new ControleEntregasSlaService(new EntregaAlertaSlaRepository(db), cenario.Relogio).ReservarAsync(CanalAlertaSla.Painel);
        }
        var ids = new List<Guid>();
        for (var pagina = 1; pagina <= 6; pagina++)
        {
            var resultado = await cenario.Listar(PapelUsuario.Supervisor, $"?pagina={pagina}&tamanho=1");
            Assert.Equal(6, resultado.NaoLidas);
            var item = Assert.Single(resultado.Itens);
            Assert.True(item.Cancelada);
            ids.Add(item.Id);
        }
        Assert.Equal(6, ids.Distinct().Count());
        Assert.Equal(ids[0], (await cenario.Listar(PapelUsuario.Supervisor, "?pagina=1&tamanho=1")).Itens[0].Id);
        Assert.Empty((await cenario.Listar(PapelUsuario.Supervisor, "?pagina=7&tamanho=1")).Itens);
        using var response = await cenario.Enviar(HttpMethod.Get, Rota);
        Assert.True(response.Headers.CacheControl?.NoStore);
        var texto = await response.Content.ReadAsStringAsync();
        Assert.DoesNotContain("DADO_INTERNO", texto);
        Assert.DoesNotContain("email", texto.ToLowerInvariant());
        Assert.DoesNotContain("token", texto.ToLowerInvariant());
        Assert.DoesNotContain("destinatarioId", texto);
    }

    [Theory]
    [InlineData("?pagina=0")]
    [InlineData("?pagina=-1")]
    [InlineData("?pagina=10001")]
    [InlineData("?tamanho=0")]
    [InlineData("?tamanho=101")]
    public async Task LimitesPaginacao(string query)
    {
        await using var cenario = await Criar();
        using var response = await cenario.Enviar(HttpMethod.Get, Rota + query);
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task PapelRevogadoNoBanco_ImpedeJwtAntigoDeConsultarHistorico()
    {
        await using var cenario = await Criar();
        using var request = new HttpRequestMessage(HttpMethod.Get, Rota);
        cenario.App.AuthenticateInterno(request, cenario.Usuarios[PapelUsuario.Agente], PapelUsuario.Admin);
        await using (var db = cenario.Context())
        {
            var agente = await db.Usuarios.SingleAsync(u => u.Id == cenario.Usuarios[PapelUsuario.Agente]);
            agente.AlterarGrupoEmpresa((await db.GrupoEmpresas.SingleAsync()).Id);
            agente.AlterarPapel(PapelUsuario.Cliente);
            await db.SaveChangesAsync();
        }
        using var response = await cenario.Client.SendAsync(request);
        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    private async Task<Cenario> Criar()
    {
        var database = await postgres.CreateDatabase();
        var cenario = new Cenario(postgres, database);
        try { await cenario.Iniciar(); return cenario; }
        catch { await cenario.DisposeAsync(); throw; }
    }
    private sealed class RelogioTeste : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => DateTimeOffset.UtcNow.AddDays(1);
    }
    private sealed class Cenario(QaPostgres postgres, string database) : IAsyncDisposable
    {
        public SlaRf06Application App { get; private set; } = null!;
        public HttpClient Client { get; private set; } = null!;
        public RelogioTeste Relogio { get; } = new();
        public Dictionary<PapelUsuario, int> Usuarios { get; } = new();
        public SupportAtosDbContext Context() => new(new DbContextOptionsBuilder<SupportAtosDbContext>().UseNpgsql(postgres.Connection(database)).Options);
        public async Task Iniciar()
        {
            await using (var db = Context())
            {
                await db.Database.MigrateAsync();
                var grupo = GrupoEmpresa.Criar("QA"); var sla = SlaCategoria.Criar("QA", "SLA", Prioridade.Media, 100, 200);
                db.AddRange(grupo, sla); await db.SaveChangesAsync();
                foreach (var papel in new[] { PapelUsuario.Agente, PapelUsuario.Supervisor, PapelUsuario.Admin, PapelUsuario.Cliente })
                {
                    var usuario = Usuario.Criar(papel.ToString(), $"{papel}@teste.invalid", grupo.Id, papel);
                    db.Usuarios.Add(usuario); await db.SaveChangesAsync();
                    Usuarios[papel] = usuario.Id;
                    if (papel != PapelUsuario.Cliente) db.UsuarioCredenciais.Add(UsuarioCredencial.Criar(usuario.Id, "hash-sintetico-nao-utilizado-para-login"));
                }
                var outro = Usuario.Criar("Outro agente", "outro@teste.invalid", grupo.Id, PapelUsuario.Agente);
                db.Usuarios.Add(outro); await db.SaveChangesAsync();
                foreach (var destinatario in new[] { Usuarios[PapelUsuario.Agente], Usuarios[PapelUsuario.Admin], outro.Id })
                {
                    var chamado = Chamado.Criar($"SA-USER-{destinatario}", Usuarios[PapelUsuario.Cliente], grupo.Id, sla, "QA", "SLA", "DADO_INTERNO_TITULO");
                    chamado.AtribuirAgente(destinatario, chamado.CriadoEm);
                    chamado.AdicionarInteracao(destinatario, TipoInteracao.NotaInterna, "DADO_INTERNO_NOTA", chamado.CriadoEm, false);
                    db.Chamados.Add(chamado);
                }
                await db.SaveChangesAsync();
                await new MonitoramentoSlaService(new MonitoramentoSlaRepository(db), Relogio).AvaliarLoteAsync();
            }
            App = new SlaRf06Application(postgres.Connection(database), relogio: Relogio);
            Client = App.CreateClient();
        }
        public async Task<HttpResponseMessage> Enviar(HttpMethod metodo, string rota, PapelUsuario papel = PapelUsuario.Agente)
        {
            using var request = new HttpRequestMessage(metodo, rota);
            App.AuthenticateInterno(request, Usuarios[papel], papel);
            return await Client.SendAsync(request);
        }
        public async Task<PaginaNotificacoesSlaDto> Listar(PapelUsuario papel = PapelUsuario.Agente, string query = "")
        {
            using var response = await Enviar(HttpMethod.Get, Rota + query, papel);
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            return (await response.Content.ReadFromJsonAsync<PaginaNotificacoesSlaDto>(Json))!;
        }
        public async Task<ContagemNotificacoesSlaDto> Contar(PapelUsuario papel = PapelUsuario.Agente)
        {
            using var response = await Enviar(HttpMethod.Get, Rota + "/nao-lidas/contagem", papel);
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            return (await response.Content.ReadFromJsonAsync<ContagemNotificacoesSlaDto>(Json))!;
        }
        public async ValueTask DisposeAsync()
        {
            Client?.Dispose();
            if (App is not null) await App.DisposeAsync();
            await postgres.DropDatabase(database);
        }
    }
}
