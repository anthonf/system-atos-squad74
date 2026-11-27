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
public sealed class ConfiguracaoSlaApiTests(QaPostgres postgres)
{
    private const string Rota = "/api/sla-categorias/configuracoes";
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { Converters = { new JsonStringEnumConverter() } };
    private static SalvarConfiguracaoSlaInput Input(string categoria = "Nova", int resposta = 30, int resolucao = 90, bool ativo = true, int? versao = null, Prioridade prioridade = Prioridade.Media)
        => new("QA", categoria, prioridade, resposta, resolucao, ativo, versao);

    [Theory]
    [InlineData("ausente", 401)]
    [InlineData("automacao", 401)]
    [InlineData("portal", 401)]
    [InlineData("Cliente", 403)]
    [InlineData("Agente", 403)]
    [InlineData("Supervisor", 403)]
    public async Task TodasOperacoes_ExigemAdminJwt(string auth, int status)
    {
        await using var c = await Criar();
        foreach (var (method, path) in new[] { (HttpMethod.Get, Rota), (HttpMethod.Post, Rota), (HttpMethod.Put, Rota + "/1") })
        {
            using var response = await c.Enviar(method, path, Input(), auth);
            Assert.Equal(status, (int)response.StatusCode);
        }
        await using var db = c.Context();
        Assert.Empty(await db.LogsAuditoria.ToListAsync());
    }

    [Fact]
    public async Task CriarEditar_ListarEAuditar_SemAlterarContratoECiclos()
    {
        await using var c = await Criar();
        using var created = await c.Enviar(HttpMethod.Post, Rota, Input());
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var regra = (await created.Content.ReadFromJsonAsync<ConfiguracaoSlaDto>(Json))!;
        int chamadoId;
        DateTime prazo, resposta;
        await using (var db = c.Context())
        {
            var sla = (await new SlaCategoriaRepository(db).GetByProdutoECategoriaAsync("QA", "Nova"))!;
            var chamado = Chamado.Criar("SA-CONFIG-ANTIGO", c.Usuarios[PapelUsuario.Cliente], c.GrupoId, sla, "QA", "Nova", "Antes");
            prazo = chamado.SlaPrazo; resposta = chamado.SlaPrazoResposta!.Value;
            chamado.MudarStatus(StatusChamado.Resolvido, chamado.CriadoEm.AddSeconds(1), c.Usuarios[PapelUsuario.Admin]);
            chamado.MudarStatus(StatusChamado.Aberto, chamado.CriadoEm.AddSeconds(2), c.Usuarios[PapelUsuario.Admin]);
            db.Chamados.Add(chamado); await db.SaveChangesAsync(); chamadoId = chamado.Id;
            // Captura o contrato persistido: timestamp PostgreSQL tem precisão de microssegundos.
            var persistido = await db.Chamados.AsNoTracking().SingleAsync(x => x.Id == chamadoId);
            prazo = persistido.SlaPrazo; resposta = persistido.SlaPrazoResposta!.Value;
        }
        using var edited = await c.Enviar(HttpMethod.Put, Rota + $"/{regra.Id}", Input(resposta: 60, resolucao: 180, versao: regra.Versao));
        Assert.Equal(HttpStatusCode.OK, edited.StatusCode);
        using var abertura = new HttpRequestMessage(HttpMethod.Post, "/api/chamados/interno")
        {
            Content = JsonContent.Create(new CriarChamadoInput("QA", "Nova", "Mensagem inicial", "Novo chamado via API"))
        };
        c.App.AuthenticateInterno(abertura, c.Usuarios[PapelUsuario.Admin], PapelUsuario.Admin);
        using var aberto = await c.Client.SendAsync(abertura);
        Assert.Equal(HttpStatusCode.Created, aberto.StatusCode);
        var abertoDto = (await aberto.Content.ReadFromJsonAsync<ChamadoDto>(Json))!;
        await using (var db = c.Context())
        {
            var abertoDb = await db.Chamados.SingleAsync(x => x.Id == abertoDto.Id);
            Assert.Equal(TimeSpan.FromMinutes(60), abertoDb.SlaPrazoResposta - abertoDb.CriadoEm);
            Assert.Equal(TimeSpan.FromMinutes(180), abertoDb.SlaPrazo - abertoDb.CriadoEm);
            var antigo = await db.Chamados.SingleAsync(x => x.Id == chamadoId);
            Assert.Equal(prazo, antigo.SlaPrazo); Assert.Equal(resposta, antigo.SlaPrazoResposta);
            var evidence = await new ChamadoRepository(db).ObterEvidenciasSlaAsync(new[] { chamadoId });
            var apuracao = CalculadorSla.Calcular(antigo, evidence[chamadoId], antigo.CriadoEm.AddSeconds(3));
            Assert.Equal(2, apuracao.Ciclos.Count);
            var sla = (await new SlaCategoriaRepository(db).GetByProdutoECategoriaAsync("QA", "Nova"))!;
            var novo = Chamado.Criar("SA-CONFIG-NOVO", c.Usuarios[PapelUsuario.Cliente], c.GrupoId, sla, "QA", "Nova", "Depois");
            Assert.Equal(TimeSpan.FromMinutes(60), novo.SlaPrazoResposta - novo.CriadoEm);
            Assert.Equal(TimeSpan.FromMinutes(180), novo.SlaPrazo - novo.CriadoEm);
            var logs = await db.LogsAuditoria.Where(l => l.SlaCategoriaId == regra.Id).OrderBy(l => l.Id).ToListAsync();
            Assert.Equal(2, logs.Count); Assert.Null(logs[0].ValorAnterior);
            Assert.Contains("180", logs[1].ValorNovo!); Assert.Contains("90", logs[1].ValorAnterior!);
            Assert.All(logs, l => { Assert.Null(l.ChamadoId); Assert.Equal(c.Usuarios[PapelUsuario.Admin], l.UsuarioId); Assert.Equal(DateTimeKind.Utc, l.Data.Kind); });
        }
        using var list = await c.Enviar(HttpMethod.Get, Rota);
        Assert.Equal(HttpStatusCode.OK, list.StatusCode);
        Assert.Equal(2, (await list.Content.ReadFromJsonAsync<ConfiguracaoSlaDto[]>(Json))!.Length);
    }

    [Theory]
    [InlineData(0, 90)]
    [InlineData(-1, 90)]
    [InlineData(30, 0)]
    [InlineData(90, 30)]
    public async Task PrazosInvalidos_NaoPersistem(int resposta, int resolucao)
    {
        await using var c = await Criar();
        using var response = await c.Enviar(HttpMethod.Post, Rota, Input(resposta: resposta, resolucao: resolucao));
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        await using var db = c.Context(); Assert.Equal(1, await db.SlaCategorias.CountAsync()); Assert.Empty(await db.LogsAuditoria.ToListAsync());
    }

    [Fact]
    public async Task DuplicadasInclusiveInativas_CriteriosEConcorrencia_Conflito()
    {
        await using var c = await Criar();
        using var create = await c.Enviar(HttpMethod.Post, Rota, Input(ativo: false));
        var regra = (await create.Content.ReadFromJsonAsync<ConfiguracaoSlaDto>(Json))!;
        using var duplicate = await c.Enviar(HttpMethod.Post, Rota, Input() with { Produto = " qa ", Categoria = "nova" });
        Assert.Equal(HttpStatusCode.Conflict, duplicate.StatusCode);
        using var criteria = await c.Enviar(HttpMethod.Put, Rota + $"/{regra.Id}", Input("Outra", versao: 1));
        Assert.Equal(HttpStatusCode.Conflict, criteria.StatusCode);
        var tasks = Enumerable.Range(0, 2).Select(async _ => { using var response = await c.Enviar(HttpMethod.Put, Rota + $"/{regra.Id}", Input(versao: 1)); return response.StatusCode; });
        var results = await Task.WhenAll(tasks);
        Assert.Contains(HttpStatusCode.OK, results); Assert.Contains(HttpStatusCode.Conflict, results);
        await using var db = c.Context(); Assert.Equal(2, await db.LogsAuditoria.CountAsync());
    }

    [Fact]
    public async Task AtivacaoDesativacao_PreservaCoberturaESelecaoLegada()
    {
        await using var c = await Criar();
        using var create = await c.Enviar(HttpMethod.Post, Rota, Input("Existente", prioridade: Prioridade.Urgente));
        var regra = (await create.Content.ReadFromJsonAsync<ConfiguracaoSlaDto>(Json))!;
        using var deactivate = await c.Enviar(HttpMethod.Put, Rota + $"/{regra.Id}", Input("Existente", ativo: false, versao: 1, prioridade: Prioridade.Urgente));
        Assert.Equal(HttpStatusCode.OK, deactivate.StatusCode);
        await using (var db = c.Context())
        {
            Assert.Equal(Prioridade.Media, (await new SlaCategoriaRepository(db).GetByProdutoECategoriaAsync("QA", "Existente"))!.Prioridade);
        }
        using var reactivate = await c.Enviar(HttpMethod.Put, Rota + $"/{regra.Id}", Input("Existente", versao: 2, prioridade: Prioridade.Urgente));
        Assert.Equal(HttpStatusCode.OK, reactivate.StatusCode);
        await using (var db = c.Context())
        {
            Assert.Equal(Prioridade.Urgente, (await new SlaCategoriaRepository(db).GetByProdutoECategoriaAsync("QA", "Existente"))!.Prioridade);
        }
        using var onlyCreate = await c.Enviar(HttpMethod.Post, Rota, Input());
        var only = (await onlyCreate.Content.ReadFromJsonAsync<ConfiguracaoSlaDto>(Json))!;
        using var blocked = await c.Enviar(HttpMethod.Put, Rota + $"/{only.Id}", Input(ativo: false, versao: 1));
        Assert.Equal(HttpStatusCode.Conflict, blocked.StatusCode);
    }

    [Fact]
    public async Task RegraLegadaComGrafiaDistinta_PermiteEditarSemRenomear()
    {
        await using var c = await Criar();
        int id;
        await using (var db = c.Context())
        {
            var legado = SlaCategoria.Criar("qa", "Existente", Prioridade.Media, 30, 90);
            db.Add(legado); await db.SaveChangesAsync(); id = legado.Id;
        }
        using var response = await c.Enviar(HttpMethod.Put, Rota + $"/{id}", Input("Existente", versao: 1) with { Produto = "qa" });
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("qa", (await response.Content.ReadFromJsonAsync<ConfiguracaoSlaDto>(Json))!.Produto);
    }

    [Fact]
    public async Task FalhaNaAuditoria_ReverteTambemARegra()
    {
        await using var c = await Criar();
        await using (var db = c.Context())
            await Assert.ThrowsAsync<DbUpdateException>(() => new ConfiguracaoSlaRepository(db).SalvarAsync(null, Input(), int.MaxValue, default));
        await using var after = c.Context();
        Assert.Equal(1, await after.SlaCategorias.CountAsync());
        Assert.Empty(await after.LogsAuditoria.ToListAsync());
    }

    [Fact]
    public async Task DesativacoesConcorrentes_NaoRemovemUltimaRegraAtiva()
    {
        await using var c = await Criar();
        using var created = await c.Enviar(HttpMethod.Post, Rota, Input("Existente", prioridade: Prioridade.Urgente));
        var segunda = (await created.Content.ReadFromJsonAsync<ConfiguracaoSlaDto>(Json))!;
        int primeiraId;
        await using (var db = c.Context()) primeiraId = await db.SlaCategorias.Where(s => s.Id != segunda.Id).Select(s => s.Id).SingleAsync();
        var tasks = new[] { (primeiraId, Prioridade.Media), (segunda.Id, Prioridade.Urgente) }.Select(async item =>
        {
            using var response = await c.Enviar(HttpMethod.Put, Rota + $"/{item.Item1}", Input("Existente", ativo: false, versao: 1, prioridade: item.Item2));
            return response.StatusCode;
        });
        var results = await Task.WhenAll(tasks);
        Assert.Contains(HttpStatusCode.OK, results); Assert.Contains(HttpStatusCode.Conflict, results);
        await using var after = c.Context(); Assert.Equal(1, await after.SlaCategorias.CountAsync(s => s.Ativo));
    }

    private async Task<Cenario> Criar()
    {
        var c = new Cenario(postgres, await postgres.CreateDatabase());
        try { await c.Iniciar(); return c; } catch { await c.DisposeAsync(); throw; }
    }
    private sealed class Cenario(QaPostgres postgres, string database) : IAsyncDisposable
    {
        public SlaRf06Application App { get; private set; } = null!;
        public HttpClient Client { get; private set; } = null!;
        public int GrupoId { get; private set; }
        public Dictionary<PapelUsuario, int> Usuarios { get; } = new();
        public SupportAtosDbContext Context() => new(new DbContextOptionsBuilder<SupportAtosDbContext>().UseNpgsql(postgres.Connection(database)).Options);
        public async Task Iniciar()
        {
            await using var db = Context(); await db.Database.MigrateAsync();
            var grupo = GrupoEmpresa.Criar("QA"); db.Add(grupo); await db.SaveChangesAsync(); GrupoId = grupo.Id;
            db.Add(SlaCategoria.Criar("QA", "Existente", Prioridade.Media, 60, 120));
            foreach (var papel in Enum.GetValues<PapelUsuario>())
            {
                var user = Usuario.Criar(papel.ToString(), $"{papel}@teste.invalid", grupo.Id, papel);
                db.Add(user); await db.SaveChangesAsync(); Usuarios[papel] = user.Id;
                if (papel != PapelUsuario.Cliente) db.Add(UsuarioCredencial.Criar(user.Id, "hash-qa"));
            }
            await db.SaveChangesAsync();
            App = new SlaRf06Application(postgres.Connection(database)); Client = App.CreateClient();
        }
        public async Task<HttpResponseMessage> Enviar(HttpMethod method, string path, SalvarConfiguracaoSlaInput? input = null, string auth = "Admin")
        {
            using var request = new HttpRequestMessage(method, path);
            if (input is not null) request.Content = JsonContent.Create(input, options: Json);
            if (auth == "portal") App.Authenticate(request, false);
            else if (auth == "automacao") App.AuthenticateAutomation(request);
            else if (Enum.TryParse<PapelUsuario>(auth, out var papel))
            {
                if (papel == PapelUsuario.Cliente) App.Authenticate(request, true, papel);
                else App.AuthenticateInterno(request, Usuarios[papel], papel);
            }
            return await Client.SendAsync(request);
        }
        public async ValueTask DisposeAsync()
        {
            Client?.Dispose(); if (App is not null) await App.DisposeAsync(); await postgres.DropDatabase(database);
        }
    }
}
