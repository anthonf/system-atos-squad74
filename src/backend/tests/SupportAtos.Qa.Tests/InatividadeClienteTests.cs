using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using SupportAtos.Application.DTOs;
using SupportAtos.Domain.Entities;
using SupportAtos.Domain.Enums;
using SupportAtos.Infrastructure.Persistence;
using SupportAtos.Infrastructure.Repositories;

namespace SupportAtos.Qa.Tests;

[Collection("QA isolado")]
public sealed class InatividadeClienteTests(QaPostgres postgres)
{
    private const string Route = "/api/automacao/inatividade-cliente/execucoes";

    [Theory]
    [InlineData(3599, 0)]
    [InlineData(3600, 1)]
    [InlineData(3601, 1)]
    public async Task Prazo_InclusiveNoLimite(int segundos, int fechados)
    {
        await using var c = await Novo(); c.Clock.Now = c.Entrada.AddSeconds(segundos);
        Assert.Equal(fechados, (await c.Executar()).Fechados);
        await using var db = c.Db(); var ticket = await db.Chamados.SingleAsync();
        Assert.Equal(fechados == 1 ? StatusChamado.Fechado : StatusChamado.AguardandoCliente, ticket.Status);
        if (fechados == 1) Assert.Equal(c.Clock.Now, ticket.FechadoEm);
    }

    [Theory]
    [InlineData("cliente-antes", 1)]
    [InlineData("cliente-depois", 0)]
    [InlineData("cliente-igual", 0)]
    [InlineData("equipe-publica", 1)]
    [InlineData("nota-interna", 1)]
    public async Task RespostasEInteracoes(string tipo, int esperado)
    {
        await using var c = await Novo();
        await using (var db = c.Db())
        {
            var ticket = await db.Chamados.SingleAsync();
            ticket.AdicionarInteracao(tipo.StartsWith("cliente") ? c.Cliente : c.Agente,
                tipo == "nota-interna" ? TipoInteracao.NotaInterna : TipoInteracao.Publica, "DADO_SINTETICO",
                tipo == "cliente-antes" ? c.Entrada.AddMilliseconds(-1) : tipo == "cliente-igual" ? c.Entrada : c.Entrada.AddSeconds(1),
                tipo == "equipe-publica");
            await db.SaveChangesAsync();
        }
        Assert.Equal(esperado, (await c.Executar()).Fechados);
    }

    [Theory]
    [InlineData(StatusChamado.EmAndamento)]
    [InlineData(StatusChamado.Resolvido)]
    [InlineData(StatusChamado.Fechado)]
    public async Task SaidaDoEstadoImpedeAcao(StatusChamado status)
    {
        await using var c = await Novo();
        await using (var db = c.Db())
        {
            var ticket = await db.Chamados.SingleAsync(); ticket.MudarStatus(status, c.Entrada.AddSeconds(1), c.Agente); await db.SaveChangesAsync();
        }
        Assert.Equal(0, (await c.Executar()).Fechados);
        await using var verify = c.Db(); Assert.Equal(status, (await verify.Chamados.SingleAsync()).Status);
        Assert.Empty(await verify.LogsAuditoria.Where(l => l.Acao == "AutomacaoInatividadeCliente").ToListAsync());
    }

    [Fact]
    public async Task ReentradaUsaUltimoCiclo_EPreservaRespostaAnterior()
    {
        await using var c = await Novo();
        await using (var db = c.Db())
        {
            var ticket = await db.Chamados.SingleAsync();
            ticket.AdicionarInteracao(c.Cliente, TipoInteracao.Publica, "Resposta anterior", c.Entrada.AddSeconds(1), false);
            ticket.MudarStatus(StatusChamado.EmAndamento, c.Entrada.AddMinutes(20), c.Agente);
            ticket.MudarStatus(StatusChamado.AguardandoCliente, c.Entrada.AddMinutes(30), c.Agente);
            await db.SaveChangesAsync();
        }
        c.Clock.Now = c.Entrada.AddMinutes(60); Assert.Equal(0, (await c.Executar()).Fechados);
        c.Clock.Now = c.Entrada.AddMinutes(90); Assert.Equal(1, (await c.Executar()).Fechados);
        await using var verify = c.Db(); Assert.Single(await verify.Interacoes.ToListAsync());
    }

    [Theory]
    [InlineData("historico")]
    [InlineData("instante")]
    public async Task EvidenciaInsuficienteNaoFecha(string tipo)
    {
        await using var c = await Novo();
        await using (var db = c.Db())
        {
            if (tipo == "historico") await db.Database.ExecuteSqlRawAsync("DELETE FROM log_auditoria");
            else await db.Database.ExecuteSqlRawAsync("UPDATE chamado SET aguardando_desde=NULL");
        }
        Assert.Equal(0, (await c.Executar()).Fechados);
    }

    [Fact]
    public async Task ConcorrenciaEReexecucao_ApenasUmaTransicaoEAuditoriaAtomica()
    {
        await using var c = await Novo();
        var results = await Task.WhenAll(Enumerable.Range(0, 8).Select(_ => c.Executar()));
        Assert.Equal(1, results.Sum(r => r.Fechados)); Assert.Equal(0, (await c.Executar()).Fechados);
        await using var db = c.Db();
        var log = Assert.Single(await db.LogsAuditoria.Where(l => l.ValorNovo == "Fechado" && l.Acao == "StatusAlterado").ToListAsync());
        Assert.Null(log.UsuarioId); Assert.Equal("AguardandoCliente", log.ValorAnterior); Assert.Equal(c.Clock.Now, log.Data);
        var automacao = Assert.Single(await db.LogsAuditoria.Where(l => l.Acao == "AutomacaoInatividadeCliente").ToListAsync());
        Assert.Equal("automacao:inatividade-cliente", automacao.ValorNovo); Assert.Equal(log.Data, automacao.Data);
        Assert.Equal(c.Entrada.ToString("O"), automacao.ValorAnterior);
        Assert.Single(c.Parent.Capture.Requests); Assert.Contains("chamado.fechado", c.Parent.Capture.Requests[0].Body);
        var ticket = await db.Chamados.SingleAsync(); Assert.Equal(c.SlaPrazo, ticket.SlaPrazo);
    }

    [Fact]
    public async Task RespostaComLockConcorrente_AutomacaoPulaEDepoisRespeitaResposta()
    {
        await using var c = await Novo();
        await using var db = c.Db(); var repo = new ChamadoRepository(db);
        await using var scope = await repo.BloquearAtualizacaoAsync("SA-INATIVO");
        var ticket = (await repo.GetByCodigoPublicoAsync("SA-INATIVO"))!;
        ticket.AdicionarInteracao(c.Cliente, TipoInteracao.Publica, "Resposta concorrente", c.Entrada.AddSeconds(1), false);
        Assert.Equal(0, (await c.Executar()).Fechados);
        await db.SaveChangesAsync(); await scope.ConfirmarAsync();
        Assert.Equal(0, (await c.Executar()).Fechados);
    }

    [Theory]
    [InlineData("resposta")]
    [InlineData("status")]
    public async Task FluxosHttpCompartilhamLockELeemEstadoAtual(string operacao)
    {
        await using var c = await Novo();
        await using var db = c.Db(); var repo = new ChamadoRepository(db);
        await using var scope = await repo.BloquearAtualizacaoAsync("SA-INATIVO");
        // Requisicao real precisa aguardar o lock antes de carregar o agregado.
        using var request = new HttpRequestMessage(operacao == "resposta" ? HttpMethod.Post : HttpMethod.Patch,
            "/api/chamados/SA-INATIVO/" + (operacao == "resposta" ? "interacoes" : "status")) {
            Content = operacao == "resposta" ? JsonContent.Create(new { tipo = "Publica", mensagem = "Resposta HTTP" })
                : JsonContent.Create(new { novoStatus = "EmAndamento" }) };
        c.Parent.AuthenticateInterno(request, c.Agente, PapelUsuario.Agente);
        var responseTask = c.Client.SendAsync(request); await Task.Delay(150); Assert.False(responseTask.IsCompleted);
        var ticket = (await repo.GetByCodigoPublicoAsync("SA-INATIVO"))!;
        ticket.MudarStatus(StatusChamado.Fechado, c.Clock.Now, c.Agente);
        await db.SaveChangesAsync(); await scope.ConfirmarAsync();
        using var response = await responseTask; Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        await using var verify = c.Db(); Assert.Empty(await verify.Interacoes.ToListAsync());
        Assert.Equal(StatusChamado.Fechado, (await verify.Chamados.SingleAsync()).Status);
    }

    [Theory]
    [InlineData("ausente", 401)]
    [InlineData("invalida", 401)]
    [InlineData("portal", 403)]
    [InlineData("jwt-agente", 401)]
    [InlineData("jwt-cliente", 401)]
    public async Task Autorizacao(string auth, int esperado)
    {
        await using var c = await Novo(); using var r = await c.Post(new { }, auth);
        Assert.Equal(esperado, (int)r.StatusCode); await using var db = c.Db();
        Assert.Equal(StatusChamado.AguardandoCliente, (await db.Chamados.SingleAsync()).Status);
    }

    [Theory]
    [InlineData("{\"tamanho\":0}")]
    [InlineData("{\"tamanho\":1001}")]
    [InlineData("{\"depoisId\":-1}")]
    [InlineData("{\"acao\":\"Fechar\"}")]
    [InlineData("{\"prazoMinutos\":1}")]
    public async Task ContratoNaoAceitaPoliticaArbitraria(string body)
    {
        await using var c = await Novo(); using var request = new HttpRequestMessage(HttpMethod.Post, Route) {
            Content = new StringContent(body, System.Text.Encoding.UTF8, "application/json") };
        c.Parent.AuthenticateAutomation(request); using var r = await c.Client.SendAsync(request); Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);
    }

    [Fact]
    public async Task DesabilitadaNaoProcessa()
    {
        await using var c = await Novo(false); var r = await c.Executar(); Assert.False(r.Habilitada); Assert.Equal(0, r.Avaliados);
    }

    [Fact]
    public async Task FalhaNaAuditoria_ReverteFechamentoESemWebhook_PermiteRetomar()
    {
        await using var c = await Novo();
        await using (var db = c.Db())
        {
            await db.Database.ExecuteSqlRawAsync("""
                CREATE FUNCTION recusar_automacao() RETURNS trigger LANGUAGE plpgsql AS $$
                BEGIN IF NEW.acao = 'AutomacaoInatividadeCliente' THEN RAISE EXCEPTION 'Falha sintetica'; END IF; RETURN NEW; END $$;
                CREATE TRIGGER recusar_automacao BEFORE INSERT ON log_auditoria FOR EACH ROW EXECUTE FUNCTION recusar_automacao();
                """);
        }
        using (var response = await c.Post(new { })) Assert.Equal(HttpStatusCode.InternalServerError, response.StatusCode);
        await using (var db = c.Db())
        {
            Assert.Equal(StatusChamado.AguardandoCliente, (await db.Chamados.SingleAsync()).Status);
            Assert.Single(await db.LogsAuditoria.ToListAsync()); Assert.Empty(c.Parent.Capture.Requests);
            await db.Database.ExecuteSqlRawAsync("DROP TRIGGER recusar_automacao ON log_auditoria; DROP FUNCTION recusar_automacao();");
        }
        Assert.Equal(1, (await c.Executar()).Fechados);
    }

    [Theory]
    [InlineData("InatividadeCliente:Acao", "Escalonar")]
    [InlineData("InatividadeCliente:PrazoMinutos", "0")]
    public async Task ConfiguracaoInvalidaImpedeStartup(string setting, string value)
    {
        await using var c = await Novo();
        await using var app = c.Parent.WithWebHostBuilder(b => b.UseSetting(setting, value));
        Assert.Throws<Microsoft.Extensions.Options.OptionsValidationException>(() => app.CreateClient());
    }

    [Fact]
    public async Task LotesAvancamCursorESemDadosInternos()
    {
        await using var c = await Novo();
        await using (var db = c.Db())
        {
            var original = await db.Chamados.SingleAsync(); var sla = await db.SlaCategorias.SingleAsync();
            var outro = Chamado.Criar("SA-INATIVO-2", c.Cliente, original.GrupoEmpresaId, sla, "QA", "Inatividade", "TITULO_INTERNO");
            outro.MudarStatus(StatusChamado.AguardandoCliente, c.Entrada, c.Agente); db.Add(outro); await db.SaveChangesAsync();
        }
        using var first = await c.Post(new { tamanho = 1 }); var a = (await first.Content.ReadFromJsonAsync<ResultadoInatividadeCliente>())!;
        using var second = await c.Post(new { tamanho = 1, depoisId = a.ProximoId }); var b = (await second.Content.ReadFromJsonAsync<ResultadoInatividadeCliente>())!;
        Assert.Equal(1, a.Fechados); Assert.Equal(1, b.Fechados); Assert.True(b.ProximoId > a.ProximoId);
        using var last = await c.Post(new { tamanho = 1, depoisId = b.ProximoId });
        Assert.Equal(0, (await last.Content.ReadFromJsonAsync<ResultadoInatividadeCliente>())!.Avaliados);
        Assert.DoesNotContain("TITULO_INTERNO", await second.Content.ReadAsStringAsync());
    }

    private async Task<Cenario> Novo(bool habilitada = true)
    {
        var database = await postgres.CreateDatabase(); var c = new Cenario(postgres, database);
        try { await c.Start(habilitada); return c; } catch { await c.DisposeAsync(); throw; }
    }
    private sealed class Clock : TimeProvider
    {
        public DateTime Now { get; set; }
        public override DateTimeOffset GetUtcNow() => new(Now);
    }
    private sealed class Cenario(QaPostgres postgres, string database) : IAsyncDisposable
    {
        public Clock Clock { get; } = new();
        public SlaRf06Application Parent { get; private set; } = null!;
        private WebApplicationFactory<Program> App { get; set; } = null!;
        public HttpClient Client { get; private set; } = null!;
        public DateTime Entrada { get; private set; }
        public DateTime SlaPrazo { get; private set; }
        public int Cliente { get; private set; }
        public int Agente { get; private set; }
        public SupportAtosDbContext Db() => new(new DbContextOptionsBuilder<SupportAtosDbContext>().UseNpgsql(postgres.Connection(database)).Options);
        public async Task Start(bool habilitada)
        {
            await using (var db = Db())
            {
                await db.Database.MigrateAsync(); var group = GrupoEmpresa.Criar("Inatividade QA");
                var sla = SlaCategoria.Criar("QA", "Inatividade", Prioridade.Media, 10, 20);
                var agent = Usuario.Criar("Agente QA", "agente@teste.invalid", null, PapelUsuario.Agente);
                db.AddRange(group, sla, agent); await db.SaveChangesAsync(); Agente = agent.Id;
                db.Add(UsuarioCredencial.Criar(Agente, "hash-nao-utilizado-para-login"));
                var customer = Usuario.Criar("Cliente QA", "cliente@teste.invalid", group.Id, PapelUsuario.Cliente);
                db.Add(customer); await db.SaveChangesAsync(); Cliente = customer.Id;
                var ticket = Chamado.Criar("SA-INATIVO", Cliente, group.Id, sla, "QA", "Inatividade", "Sintetico");
                // Microsegundos sao a precisao do timestamp PostgreSQL.
                Entrada = new DateTime(DateTime.UtcNow.Ticks / 10 * 10, DateTimeKind.Utc);
                ticket.AtribuirAgente(Agente, Entrada);
                ticket.MudarStatus(StatusChamado.AguardandoCliente, Entrada, Agente); db.Add(ticket); await db.SaveChangesAsync();
                SlaPrazo = (await db.Chamados.AsNoTracking().SingleAsync()).SlaPrazo;
                Clock.Now = Entrada.AddMinutes(60);
            }
            Parent = new SlaRf06Application(postgres.Connection(database), relogio: Clock);
            App = Parent.WithWebHostBuilder(b => {
                b.UseSetting("InatividadeCliente:Habilitada", habilitada.ToString());
                b.UseSetting("InatividadeCliente:PrazoMinutos", "60"); b.UseSetting("InatividadeCliente:Acao", "Fechar");
            }); Client = App.CreateClient();
        }
        public async Task<HttpResponseMessage> Post(object body, string auth = "automacao")
        {
            using var q = new HttpRequestMessage(HttpMethod.Post, Route) { Content = JsonContent.Create(body) };
            if (auth == "automacao") Parent.AuthenticateAutomation(q);
            if (auth == "portal") Parent.Authenticate(q, false);
            if (auth == "invalida") q.Headers.Add("X-Api-Key", "invalida");
            if (auth.StartsWith("jwt")) Parent.AuthenticateInterno(q, Agente, auth == "jwt-cliente" ? PapelUsuario.Cliente : PapelUsuario.Agente);
            return await Client.SendAsync(q);
        }
        public async Task<ResultadoInatividadeCliente> Executar()
        {
            using var r = await Post(new { }); Assert.Equal(HttpStatusCode.OK, r.StatusCode);
            Assert.True(r.Headers.CacheControl?.NoStore);
            return (await r.Content.ReadFromJsonAsync<ResultadoInatividadeCliente>())!;
        }
        public async ValueTask DisposeAsync()
        {
            Client?.Dispose(); if (App is not null) await App.DisposeAsync(); if (Parent is not null) await Parent.DisposeAsync();
            await postgres.DropDatabase(database);
        }
    }
}
