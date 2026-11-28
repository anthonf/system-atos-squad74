using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
using SupportAtos.Application.DTOs;
using SupportAtos.Domain.Entities;
using SupportAtos.Domain.Enums;
using SupportAtos.Infrastructure.Persistence;

namespace SupportAtos.Qa.Tests;

[Collection("QA isolado")]
public sealed class AutomacaoSlaApiTests(QaPostgres postgres)
{
    private const string Base = "/api/automacao/sla/";
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter() }
    };

    [Theory]
    [InlineData("ausente", 401)]
    [InlineData("invalida", 401)]
    [InlineData("portal", 403)]
    [InlineData("jwt-agente", 401)]
    [InlineData("jwt-admin", 401)]
    [InlineData("jwt-cliente", 401)]
    [InlineData("invalida+jwt", 401)]
    public async Task Autorizacao_TresOperacoesExigemApiKeyDeAutomacao(string autenticacao, int esperado)
    {
        await using var cenario = await Criar();
        foreach (var (path, body) in new (string, object)[]
        {
            ("avaliacoes", new { }), ("entregas/reservas", new { canal = "Email" }),
            ("entregas/resultados", new { resultados = new[] { new { entregaId = Guid.NewGuid(), tokenReserva = Guid.NewGuid(), resultado = "Sucesso" } } })
        })
        {
            using var response = await cenario.Post(path, body, autenticacao);
            Assert.Equal(esperado, (int)response.StatusCode);
        }
        await using var db = cenario.Context();
        Assert.Empty(await db.AlertasSla.ToListAsync());
        Assert.Empty(await db.EntregasAlertaSla.ToListAsync());
    }

    [Theory]
    [InlineData("avaliacoes", "{\"tamanho\":0}")]
    [InlineData("avaliacoes", "{\"tamanho\":1001}")]
    [InlineData("avaliacoes", "{\"depoisId\":-1}")]
    [InlineData("avaliacoes", "{\"prazo\":\"2099-01-01\"}")]
    [InlineData("entregas/reservas", "{\"canal\":\"Email\",\"limite\":101}")]
    [InlineData("entregas/reservas", "{\"canal\":\"Email\",\"limite\":0}")]
    [InlineData("entregas/reservas", "{\"canal\":999}")]
    [InlineData("entregas/reservas", "{}")]
    [InlineData("entregas/reservas", "{\"canal\":\"Email\",\"destinatarioId\":1}")]
    [InlineData("entregas/reservas", "{\"canal\":\"Email\",\"duracao\":3600}")]
    [InlineData("entregas/reservas", "{\"canal\":\"Email\",\"maxTentativas\":999}")]
    [InlineData("entregas/resultados", "{\"resultados\":[]}")]
    [InlineData("entregas/resultados", "{\"resultados\":null}")]
    [InlineData("entregas/resultados", "{\"resultados\":[{\"status\":\"Enviada\"}]}")]
    public async Task Contrato_RejeitaParametrosForaDoLimiteEComandosArbitrarios(string path, string body)
    {
        await using var cenario = await Criar();
        using var request = new HttpRequestMessage(HttpMethod.Post, Base + path)
        { Content = new StringContent(body, Encoding.UTF8, "application/json") };
        cenario.App.AuthenticateAutomation(request);
        using var response = await cenario.Client.SendAsync(request);
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        await using var db = cenario.Context();
        Assert.Empty(await db.AlertasSla.ToListAsync());
    }

    [Fact]
    public async Task AvaliacaoRepetida_ReservaMinimaESeparacaoDeCanais()
    {
        await using var cenario = await Criar();
        Assert.Equal(1, (await cenario.Avaliar()).AlertasCriados);
        Assert.Equal(0, (await cenario.Avaliar()).AlertasCriados);
        var email = await cenario.Reservar();
        Assert.Equal(2, email.Processadas);
        Assert.Equal(0, email.Canceladas);
        Assert.Equal(2, email.Entregas.Count);
        Assert.All(email.Entregas, e =>
        {
            Assert.Equal(CanalAlertaSla.Email, e.Canal);
            Assert.EndsWith("@teste.invalid", e.Destinatario.Email);
            Assert.NotEqual(Guid.Empty, e.TokenReserva);
            Assert.Equal(cenario.Relogio.Agora.AddMinutes(5), e.ReservadaAte);
            Assert.Equal(cenario.Chamado.SlaPrazoResposta, e.Prazo);
        });
        var painel = await cenario.Reservar("Painel");
        Assert.Equal(2, painel.Entregas.Count);
        Assert.All(painel.Entregas, e => Assert.Null(e.Destinatario.Email));
        Assert.Empty(email.Entregas.Select(e => e.EntregaId).Intersect(painel.Entregas.Select(e => e.EntregaId)));
        using var response = await cenario.Post("entregas/reservas", new { canal = "Email" });
        Assert.True(response.Headers.CacheControl?.NoStore);
        Assert.Empty((await response.Content.ReadFromJsonAsync<ReservaNotificacoesSlaDto>(Json))!.Entregas);
        var payload = JsonSerializer.Serialize(email, Json);
        Assert.DoesNotContain("DADO_INTERNO", payload);
        Assert.DoesNotContain("descricao", payload.ToLowerInvariant());
        Assert.DoesNotContain("interacoes", payload.ToLowerInvariant());
        Assert.DoesNotContain("titulo", payload.ToLowerInvariant());
        await using var db = cenario.Context();
        Assert.All(await db.EntregasAlertaSla.ToListAsync(), e => Assert.Null(e.EnviadaEm));
        Assert.Empty(cenario.App.Capture.Requests);
    }

    [Fact]
    public async Task ReservasHttpConcorrentes_NaoEntregamMesmoItemDuasVezes()
    {
        await using var cenario = await Criar();
        await cenario.Avaliar();
        var lotes = await Task.WhenAll(Enumerable.Range(0, 8).Select(_ => cenario.Reservar(limite: 1)));
        var entregas = lotes.SelectMany(l => l.Entregas).ToArray();
        Assert.Equal(2, entregas.Length);
        Assert.Equal(2, entregas.Select(e => e.EntregaId).Distinct().Count());
        await using var db = cenario.Context();
        Assert.Equal(2, await db.EntregasAlertaSla.CountAsync(e => e.Canal == CanalAlertaSla.Email && e.Tentativas == 1));
    }

    [Fact]
    public async Task ResultadosParciais_ConfirmacaoDuplicadaFalhaERetryIndependentes()
    {
        await using var cenario = await Criar();
        await cenario.Avaliar();
        var entregas = (await cenario.Reservar()).Entregas;
        var sucesso = entregas[0]; var falha = entregas[1];
        var resultados = await cenario.Resultados(
            new(sucesso.EntregaId, Guid.NewGuid(), ResultadoEntregaSla.Sucesso),
            new(sucesso.EntregaId, sucesso.TokenReserva, ResultadoEntregaSla.Sucesso), null,
            new(falha.EntregaId, falha.TokenReserva, ResultadoEntregaSla.Falha),
            new(Guid.Empty, Guid.Empty, null),
            new(sucesso.EntregaId, sucesso.TokenReserva, ResultadoEntregaSla.Sucesso));
        Assert.Equal(new[] { false, true, false, true, false, true }, resultados.Select(r => r.Aceito));
        Assert.False((await cenario.Resultados(new RegistroResultadoEntregaSla(sucesso.EntregaId, sucesso.TokenReserva, ResultadoEntregaSla.Falha)))[0].Aceito);
        cenario.Relogio.Agora = cenario.Relogio.Agora.AddSeconds(59);
        Assert.Empty((await cenario.Reservar()).Entregas);
        cenario.Relogio.Agora = cenario.Relogio.Agora.AddSeconds(1);
        var retry = Assert.Single((await cenario.Reservar()).Entregas);
        Assert.Equal(falha.EntregaId, retry.EntregaId);
        Assert.NotEqual(falha.TokenReserva, retry.TokenReserva);
        Assert.False((await cenario.Resultados(new RegistroResultadoEntregaSla(falha.EntregaId, falha.TokenReserva, ResultadoEntregaSla.Sucesso)))[0].Aceito);
        Assert.True((await cenario.Resultados(new RegistroResultadoEntregaSla(retry.EntregaId, retry.TokenReserva, ResultadoEntregaSla.Sucesso)))[0].Aceito);
        await using var db = cenario.Context();
        Assert.Equal(2, await db.EntregasAlertaSla.CountAsync(e => e.Status == StatusEntregaAlertaSla.Enviada));
        Assert.Equal(2, (await db.EntregasAlertaSla.SingleAsync(e => e.Id == retry.EntregaId)).Tentativas);
    }

    [Fact]
    public async Task ReservaExpirada_NaoAceitaConfirmacaoEEmiteOutroToken()
    {
        await using var cenario = await Criar();
        await cenario.Avaliar();
        var antigo = (await cenario.Reservar()).Entregas[0];
        cenario.Relogio.Agora = antigo.ReservadaAte;
        Assert.False((await cenario.Resultados(new RegistroResultadoEntregaSla(antigo.EntregaId, antigo.TokenReserva, ResultadoEntregaSla.Sucesso)))[0].Aceito);
        var nova = (await cenario.Reservar()).Entregas.Single(e => e.EntregaId == antigo.EntregaId);
        Assert.NotEqual(antigo.TokenReserva, nova.TokenReserva);
        Assert.False((await cenario.Resultados(new RegistroResultadoEntregaSla(antigo.EntregaId, antigo.TokenReserva, ResultadoEntregaSla.Falha)))[0].Aceito);
        Assert.True((await cenario.Resultados(new RegistroResultadoEntregaSla(nova.EntregaId, nova.TokenReserva, ResultadoEntregaSla.Sucesso)))[0].Aceito);
    }

    [Fact]
    public async Task RetryHttp_EsgotaCincoTentativasDefinidasPeloServidor()
    {
        await using var cenario = await Criar();
        await cenario.Avaliar();
        for (var tentativa = 1; tentativa <= 5; tentativa++)
        {
            var lote = await cenario.Reservar();
            Assert.Equal(2, lote.Entregas.Count);
            var resultados = await cenario.Resultados(lote.Entregas.Select(e =>
                new RegistroResultadoEntregaSla(e.EntregaId, e.TokenReserva, ResultadoEntregaSla.Falha)).ToArray());
            Assert.All(resultados, r => Assert.True(r.Aceito));
            cenario.Relogio.Agora = cenario.Relogio.Agora.AddMinutes(1);
        }
        Assert.Empty((await cenario.Reservar()).Entregas);
        await using var db = cenario.Context();
        Assert.All(await db.EntregasAlertaSla.Where(e => e.Canal == CanalAlertaSla.Email).ToListAsync(), e =>
        {
            Assert.Equal(5, e.Tentativas);
            Assert.Equal(StatusEntregaAlertaSla.Falha, e.Status);
        });
    }

    [Fact]
    public async Task RetomadaDeReservaObsoleta_CancelaTokenAnteriorSemConfirmarEnvio()
    {
        await using var cenario = await Criar();
        await cenario.Avaliar();
        var antigas = (await cenario.Reservar()).Entregas;
        await using (var db = cenario.Context())
        {
            var chamado = await db.Chamados.SingleAsync();
            chamado.AdicionarInteracao(cenario.AgenteId, TipoInteracao.Publica, "Resposta", cenario.Relogio.Agora.AddMinutes(1), true);
            await db.SaveChangesAsync();
        }
        cenario.Relogio.Agora = cenario.Relogio.Agora.AddMinutes(5);
        var lote = await cenario.Reservar();
        Assert.Empty(lote.Entregas);
        Assert.Equal(2, lote.Canceladas);
        var resultados = await cenario.Resultados(antigas.Select(e =>
            new RegistroResultadoEntregaSla(e.EntregaId, e.TokenReserva, ResultadoEntregaSla.Sucesso)).ToArray());
        Assert.All(resultados, r => Assert.False(r.Aceito));
    }

    [Theory]
    [InlineData("respondido")]
    [InlineData("resolvido")]
    [InlineData("fechado")]
    [InlineData("reaberto")]
    [InlineData("indeterminado")]
    [InlineData("preventivo-expirou")]
    [InlineData("agente-removido")]
    public async Task Revalidacao_CancelaObsoletosEPreservaDemaisEntregas(string situacao)
    {
        await using var cenario = await Criar();
        await cenario.Avaliar();
        var agora = cenario.Relogio.Agora.AddMinutes(1);
        await using (var db = cenario.Context())
        {
            var chamado = await db.Chamados.SingleAsync();
            if (situacao is "respondido" or "reaberto")
                chamado.AdicionarInteracao(cenario.AgenteId, TipoInteracao.Publica, "Resposta sintetica", agora, true);
            if (situacao is "resolvido" or "reaberto") chamado.MudarStatus(StatusChamado.Resolvido, agora, cenario.AgenteId);
            if (situacao == "reaberto") chamado.MudarStatus(StatusChamado.Aberto, agora.AddSeconds(1), cenario.AgenteId);
            if (situacao == "fechado") chamado.MudarStatus(StatusChamado.Fechado, agora, cenario.AgenteId);
            if (situacao == "agente-removido") chamado.AtribuirAgente(null, agora);
            await db.SaveChangesAsync();
            if (situacao == "indeterminado") await db.Database.ExecuteSqlRawAsync("UPDATE chamado SET historico_sla_completo = false");
        }
        cenario.Relogio.Agora = agora.AddSeconds(2);
        if (situacao == "preventivo-expirou")
        {
            cenario.Relogio.Agora = cenario.Chamado.SlaPrazoResposta!.Value.AddSeconds(1);
            Assert.Equal(1, (await cenario.Avaliar()).AlertasCriados);
        }
        var lote = await cenario.Reservar();
        var validas = situacao == "agente-removido" ? 1 : situacao == "preventivo-expirou" ? 2 : 0;
        Assert.Equal(validas, lote.Entregas.Count);
        Assert.Equal(situacao == "agente-removido" ? 1 : 2, lote.Canceladas);
        if (situacao == "preventivo-expirou") Assert.All(lote.Entregas, e => Assert.Equal(NivelAlertaSla.Estouro, e.Nivel));
        await using var verify = cenario.Context();
        Assert.Equal(lote.Canceladas, await verify.EntregasAlertaSla.CountAsync(e => e.Status == StatusEntregaAlertaSla.Cancelada));
        Assert.Equal(situacao == "preventivo-expirou" ? 2 : 1, await verify.AlertasSla.CountAsync());
        Assert.All(await verify.EntregasAlertaSla.Where(e => e.Status == StatusEntregaAlertaSla.Cancelada).ToListAsync(), e => Assert.Null(e.TokenReserva));
        Assert.Equal(0, (await cenario.Avaliar()).AlertasCriados);
        Assert.Empty(cenario.App.Capture.Requests);
    }

    [Fact]
    public async Task Resultados_LimiteDeCemItens()
    {
        await using var cenario = await Criar();
        using var response = await cenario.Post("entregas/resultados", new
        {
            resultados = Enumerable.Range(0, 101).Select(_ => new { entregaId = Guid.NewGuid(), tokenReserva = Guid.NewGuid(), resultado = "Sucesso" })
        });
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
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
        public DateTime Agora { get; set; }
        public override DateTimeOffset GetUtcNow() => new(Agora);
    }

    private sealed class Cenario(QaPostgres postgres, string database) : IAsyncDisposable
    {
        public RelogioTeste Relogio { get; } = new();
        public SlaRf06Application App { get; private set; } = null!;
        public HttpClient Client { get; private set; } = null!;
        public Chamado Chamado { get; private set; } = null!;
        public int AgenteId { get; private set; }
        public SupportAtosDbContext Context() => new(new DbContextOptionsBuilder<SupportAtosDbContext>()
            .UseNpgsql(postgres.Connection(database)).Options);

        public async Task Iniciar()
        {
            await using (var db = Context())
            {
                await db.Database.MigrateAsync();
                var grupo = GrupoEmpresa.Criar("QA");
                var agente = Usuario.Criar("Agente", "agente@teste.invalid", null, PapelUsuario.Agente);
                var supervisor = Usuario.Criar("Supervisor", "supervisor@teste.invalid", null, PapelUsuario.Supervisor);
                var sla = SlaCategoria.Criar("QA", "SLA", Prioridade.Media, 100, 200);
                db.AddRange(grupo, agente, supervisor, sla);
                await db.SaveChangesAsync();
                var cliente = Usuario.Criar("Cliente", "cliente@teste.invalid", grupo.Id, PapelUsuario.Cliente);
                db.Usuarios.Add(cliente);
                await db.SaveChangesAsync();
                var chamado = Chamado.Criar("SA-AUTO", cliente.Id, grupo.Id, sla, "QA", "SLA", "DADO_INTERNO_TITULO", "DADO_INTERNO_DESCRICAO");
                chamado.AtribuirAgente(agente.Id, chamado.CriadoEm);
                chamado.AdicionarInteracao(agente.Id, TipoInteracao.NotaInterna, "DADO_INTERNO_NOTA", chamado.CriadoEm, false);
                db.Chamados.Add(chamado);
                await db.SaveChangesAsync();
                Chamado = await db.Chamados.AsNoTracking().SingleAsync();
                AgenteId = agente.Id;
                Relogio.Agora = Chamado.CriadoEm.AddMinutes(80);
            }
            App = new SlaRf06Application(postgres.Connection(database), relogio: Relogio);
            Client = App.CreateClient();
        }

        public async Task<HttpResponseMessage> Post(string path, object body, string autenticacao = "automacao")
        {
            using var request = new HttpRequestMessage(HttpMethod.Post, Base + path) { Content = JsonContent.Create(body, options: Json) };
            switch (autenticacao)
            {
                case "automacao": App.AuthenticateAutomation(request); break;
                case "portal": App.Authenticate(request, false); break;
                case "invalida": request.Headers.Add("X-Api-Key", "chave-invalida-de-teste"); break;
                case "jwt-agente": App.Authenticate(request, true); break;
                case "jwt-admin": App.Authenticate(request, true, PapelUsuario.Admin); break;
                case "jwt-cliente": App.Authenticate(request, true, PapelUsuario.Cliente); break;
                case "invalida+jwt": App.Authenticate(request, true); request.Headers.Add("X-Api-Key", "chave-invalida-de-teste"); break;
            }
            return await Client.SendAsync(request);
        }

        public async Task<ResultadoMonitoramentoSla> Avaliar()
        {
            using var response = await Post("avaliacoes", new { });
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            return (await response.Content.ReadFromJsonAsync<ResultadoMonitoramentoSla>(Json))!;
        }
        public async Task<ReservaNotificacoesSlaDto> Reservar(string canal = "Email", int limite = 100)
        {
            using var response = await Post("entregas/reservas", new { canal, limite });
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            return (await response.Content.ReadFromJsonAsync<ReservaNotificacoesSlaDto>(Json))!;
        }
        public async Task<IReadOnlyList<ResultadoRegistroEntregaSlaDto>> Resultados(params RegistroResultadoEntregaSla?[] resultados)
        {
            using var response = await Post("entregas/resultados", new { resultados });
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            return (await response.Content.ReadFromJsonAsync<ResultadoRegistroEntregaSlaDto[]>(Json))!;
        }
        public async ValueTask DisposeAsync()
        {
            Client?.Dispose();
            if (App is not null) await App.DisposeAsync();
            await postgres.DropDatabase(database);
        }
    }
}
