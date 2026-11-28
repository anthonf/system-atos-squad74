using System.Data.Common;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using SupportAtos.Application.Abstractions;
using SupportAtos.Application.DTOs;
using SupportAtos.Application.Services;
using SupportAtos.Application.UseCases;
using SupportAtos.Domain.Entities;
using SupportAtos.Domain.Enums;
using SupportAtos.Infrastructure.Persistence;
using SupportAtos.Infrastructure.Repositories;

namespace SupportAtos.Qa.Tests;

[Collection("QA isolado")]
public sealed class ApuracaoSlaPersistenciaTests(QaPostgres postgres)
{
    private SupportAtosDbContext Context(string database, DbCommandInterceptor? interceptor = null)
    {
        var options = new DbContextOptionsBuilder<SupportAtosDbContext>().UseNpgsql(postgres.Connection(database));
        if (interceptor is not null) options.AddInterceptors(interceptor);
        return new(options.Options);
    }

    [Theory]
    [InlineData(-1, EstadoSla.Cumprido)]
    [InlineData(0, EstadoSla.Cumprido)]
    [InlineData(1, EstadoSla.Violado)]
    public async Task LimitesRespostaEResolucao_SobrevivemAoPostgreSql(int segundos, EstadoSla esperado)
    {
        var real = new SlaRf06Case(postgres);
        try
        {
            await real.Start();
            Assert.Equal(201, (await real.Open()).Status);
            await using (var db = Context(real.Database))
            {
                var agente = Usuario.Criar("Equipe", "equipe@teste.invalid", null, PapelUsuario.Agente);
                db.Usuarios.Add(agente);
                await db.SaveChangesAsync();
                var c = await db.Chamados.SingleAsync();
                c.AdicionarInteracao(agente.Id, TipoInteracao.Publica, "Resposta", c.SlaPrazoResposta!.Value.AddSeconds(segundos), true);
                c.MudarStatus(StatusChamado.Resolvido, c.SlaPrazo.AddSeconds(segundos), agente.Id);
                await db.SaveChangesAsync();
            }
            await using var verify = Context(real.Database);
            var codigo = await verify.Chamados.Select(c => c.CodigoPublico).SingleAsync();
            var cFinal = await new ChamadoRepository(verify).GetByCodigoPublicoComHistoricoAsync(codigo);
            var apuracao = CalculadorSla.Calcular(cFinal!, cFinal!.SlaPrazo.AddDays(1));
            Assert.Equal(esperado, apuracao.Resposta.Estado);
            Assert.Equal(esperado, apuracao.Resolucao.Estado);
            Assert.Equal(Math.Max(0, segundos), apuracao.Resposta.AtrasoSegundos);
            Assert.Equal(Math.Max(0, -segundos), apuracao.Resolucao.AntecedenciaSegundos);
        }
        finally { await real.Stop(); }
    }

    [Fact]
    public async Task RespostaClassificada_NaoMudaComPapelDoAutor_EListagemUsaTresConsultas()
    {
        var real = new SlaRf06Case(postgres);
        try
        {
            await real.Start();
            var aberto = await real.Open();
            var code = aberto.Body.GetProperty("codigoPublico").GetString()!;
            using var client = real.Application!.CreateClient();
            Assert.Equal(HttpStatusCode.Created, (await Enviar(real, client, HttpMethod.Post, $"/api/chamados/{code}/interacoes", new { mensagem = "Cliente antes da equipe", tipo = "Publica" }, false)).Status);
            Assert.Equal(HttpStatusCode.Created, (await Enviar(real, client, HttpMethod.Post, $"/api/chamados/{code}/interacoes", new { mensagem = "Nota antes da resposta", tipo = "NotaInterna" })).Status);
            Assert.Equal(201, (await real.Interact(code)).Status);
            // Outros chamados demonstram que o numero de consultas independe da quantidade.
            for (var i = 0; i < 3; i++) Assert.Equal(201, (await real.Open()).Status);
            await using (var db = Context(real.Database))
            {
                var agente = await db.Usuarios.SingleAsync(u => u.Id == 62001);
                agente.AlterarPapel(PapelUsuario.Cliente);
                await db.SaveChangesAsync();
                var dados = await db.Interacoes.OrderBy(i => i.Id).Where(i => i.Chamado!.CodigoPublico == code).ToListAsync();
                Assert.Equal(new bool?[] { false, false, false, true }, dados.Select(i => i.RespostaPublicaEquipeSla));
            }
            var contador = new Contador();
            await using var verify = Context(real.Database, contador);
            var repo = new ChamadoRepository(verify);
            var lista = await new ListarChamadosUseCase(new CurrentUser(61001, 71001), repo).Handle(new FilaChamadosQuery(GrupoEmpresaId: 72001));
            Assert.Equal(3, contador.Leituras);
            Assert.Equal(4, lista.Count);
            var resumo = lista.Single(c => c.CodigoPublico == code).ApuracaoSla!;
            Assert.Equal(EstadoSla.Cumprido, resumo.Resposta.Estado);
            var detalhe = await new ConsultarChamadoUseCase(repo, new CurrentUser(61001, 71001)).Handle(code);
            Assert.Equal(resumo.Resposta, detalhe.Chamado.ApuracaoSla!.Resposta);
            Assert.DoesNotContain(detalhe.Interacoes, i => i.Tipo == TipoInteracao.NotaInterna);
            Assert.Empty(await new ListarChamadosUseCase(new CurrentUser(62001, 72001), repo).Handle(new FilaChamadosQuery()));

            // HTTP real: contrato aditivo, filtros por empresa e apuracao para clientes.
            var http = await Enviar(real, client, HttpMethod.Get, $"/api/chamados/{code}", equipe: false);
            Assert.Equal(HttpStatusCode.OK, http.Status);
            Assert.Equal("Cumprido", http.Body.GetProperty("chamado").GetProperty("apuracaoSla").GetProperty("resposta").GetProperty("estado").GetString());
            Assert.Equal(3, http.Body.GetProperty("interacoes").GetArrayLength());
            var fila = await Enviar(real, client, HttpMethod.Get, "/api/chamados?grupoEmpresaId=72001", equipe: false);
            Assert.Equal(4, fila.Body.GetArrayLength());
        }
        finally { await real.Stop(); }
    }

    [Fact]
    public async Task AberturaInterna_NaoCumpreResposta_EReaberturasMantemSlaOriginal()
    {
        var real = new SlaRf06Case(postgres);
        try
        {
            await real.Start();
            using var client = real.Application!.CreateClient();
            var criado = await Enviar(real, client, HttpMethod.Post, "/api/chamados/interno", new
            {
                produto = "QA-SLA", categoria = "Integração", titulo = "Abertura interna", mensagemInicial = "Mensagem inicial"
            });
            Assert.Equal(HttpStatusCode.Created, criado.Status);
            var code = criado.Body.GetProperty("codigoPublico").GetString()!;
            await real.AtribuirAoAgenteAsync(code);
            var consulta = await Enviar(real, client, HttpMethod.Get, $"/api/chamados/{code}");
            Assert.Equal("Pendente", consulta.Body.GetProperty("chamado").GetProperty("apuracaoSla").GetProperty("resposta").GetProperty("estado").GetString());
            Assert.Equal(201, (await real.Interact(code)).Status);
            foreach (var status in new[] { "Resolvido", "Fechado", "Aberto", "Resolvido", "EmAndamento" })
                Assert.Equal(200, (await real.Status(code, status)).Status);
            await using var db = Context(real.Database);
            var c = await new ChamadoRepository(db).GetByCodigoPublicoComHistoricoAsync(code);
            Assert.False(c!.Interacoes.OrderBy(i => i.Id).First().RespostaPublicaEquipeSla);
            var resultado = CalculadorSla.Calcular(c, DateTime.UtcNow);
            Assert.Equal(EstadoSla.Cumprido, resultado.Resolucao.Estado);
            Assert.Equal(3, resultado.Ciclos.Count);
            Assert.Equal(resultado.Ciclos[0].ResolvidoEm, resultado.Resolucao.MomentoEfetivo);
            Assert.Equal(c.CriadoEm.AddMinutes(480), c.SlaPrazo);
            Assert.Equal(c.CriadoEm.AddMinutes(60), c.SlaPrazoResposta);
            Assert.False(db.Database.HasPendingModelChanges());
        }
        finally { await real.Stop(); }
    }

    [Fact]
    public async Task MigrationAditiva_PreservaLegadosSemClassificarPorEstimativa()
    {
        var real = new SlaRf06Case(postgres);
        try
        {
            await real.Start();
            var aberto = await real.Open();
            var code = aberto.Body.GetProperty("codigoPublico").GetString()!;
            Assert.Equal(201, (await real.Interact(code)).Status);
            Assert.Equal(200, (await real.Status(code, "Resolvido")).Status);
            await using (var db = Context(real.Database))
            {
                // Apenas no banco descartavel: simula registros que existiam no schema anterior.
                var anteriores = db.Database.GetMigrations().TakeWhile(m => !m.EndsWith("AdicionarEvidenciasApuracaoSla")).ToArray();
                var migrator = db.GetService<IMigrator>();
                await migrator.MigrateAsync(anteriores.Last());
                await migrator.MigrateAsync();
            }
            await using var verify = Context(real.Database);
            var c = await new ChamadoRepository(verify).GetByCodigoPublicoComHistoricoAsync(code);
            Assert.False(c!.HistoricoSlaCompleto);
            Assert.All(c.Interacoes, i => Assert.Null(i.RespostaPublicaEquipeSla));
            Assert.Equal(2, c.LogsAuditoria.Count);
            Assert.Equal(StatusChamado.Resolvido, c.Status);
            var apurado = CalculadorSla.Calcular(c, DateTime.UtcNow);
            Assert.Equal(EstadoSla.Indeterminado, apurado.Resposta.Estado);
            Assert.Equal(EstadoSla.Indeterminado, apurado.Resolucao.Estado);
            Assert.Null(apurado.Resolucao.MomentoEfetivo);
            Assert.NotNull(apurado.Ciclos[0].ResolvidoEm);
        }
        finally { await real.Stop(); }
    }

    [Theory]
    [InlineData(PapelUsuario.Agente, 4)]
    [InlineData(PapelUsuario.Cliente, 0)]
    public async Task SeedHistorico_ClassificaNovasInteracoesSemReclassificarExistentes(PapelUsuario papel, int respostas)
    {
        var database = await postgres.CreateDatabase();
        try
        {
            await using var db = Context(database);
            await db.Database.MigrateAsync();
            var grupo = GrupoEmpresa.Criar("Grupo do seed isolado");
            grupo.DefinirIdPortal(1);
            db.GrupoEmpresas.Add(grupo);
            db.SlaCategorias.AddRange(
                SlaCategoria.Criar("Portal", "Login", Prioridade.Alta, 60, 480),
                SlaCategoria.Criar("Portal", "Erro de sistema", Prioridade.Media, 120, 960),
                SlaCategoria.Criar("Portal", "Duvida", Prioridade.Baixa, 180, 1440));
            await db.SaveChangesAsync();
            foreach (var id in new[] { 1, 2, 3, 5, 6 })
            {
                var usuario = Usuario.Criar($"Usuario {id}", $"seed-{id}@teste.invalid", grupo.Id,
                    id is 2 or 6 ? papel : PapelUsuario.Cliente);
                usuario.DefinirIdPortal(id);
                db.Usuarios.Add(usuario);
            }
            await db.SaveChangesAsync();

            var directory = new DirectoryInfo(AppContext.BaseDirectory);
            string? path = null;
            while (directory is not null)
            {
                var candidate = Path.Combine(directory.FullName, "src", "backend", "database", "seed_chamados_exemplo.sql");
                if (File.Exists(candidate)) { path = candidate; break; }
                directory = directory.Parent;
            }
            Assert.NotNull(path);
            var script = await File.ReadAllTextAsync(path);
            await db.Database.ExecuteSqlRawAsync(script);
            var interacoes = await db.Interacoes.OrderBy(i => i.Id).ToListAsync();
            Assert.Equal(11, interacoes.Count);
            Assert.All(interacoes, i => Assert.NotNull(i.RespostaPublicaEquipeSla));
            Assert.Equal(respostas, interacoes.Count(i => i.RespostaPublicaEquipeSla == true));
            Assert.All(interacoes.Where(i => i.Tipo == TipoInteracao.NotaInterna || i.UsuarioId is 1 or 3 or 5),
                i => Assert.False(i.RespostaPublicaEquipeSla));
            Assert.All(await db.Chamados.ToListAsync(), c => Assert.False(c.HistoricoSlaCompleto));

            // Simula um registro legado e mudanca posterior do papel: o seed nao deve reclassificar.
            var legado = interacoes.First(i => i.UsuarioId == 2 && i.Tipo == TipoInteracao.Publica);
            db.Entry(legado).Property(i => i.RespostaPublicaEquipeSla).CurrentValue = null;
            foreach (var autor in await db.Usuarios.Where(u => u.Id == 2 || u.Id == 6).ToListAsync())
                autor.AlterarPapel(PapelUsuario.Cliente);
            await db.SaveChangesAsync();
            await db.Database.ExecuteSqlRawAsync(script);

            await using var verify = Context(database);
            Assert.Equal(11, await verify.Interacoes.CountAsync());
            Assert.Null((await verify.Interacoes.SingleAsync(i => i.Id == legado.Id)).RespostaPublicaEquipeSla);
            Assert.Equal(Math.Max(0, respostas - 1), await verify.Interacoes.CountAsync(i => i.RespostaPublicaEquipeSla == true));
        }
        finally { await postgres.DropDatabase(database); }
    }

    [Fact]
    public async Task ValidacaoFinalHttp_QuatroEstadosReaberturaENotasPorEmpresa()
    {
        var real = new SlaRf06Case(postgres);
        try
        {
            await real.Start();
            var abertura = await real.Open();
            Assert.Equal(201, abertura.Status);
            Assert.Equal(201, (await real.Interact(abertura.Body.GetProperty("codigoPublico").GetString()!)).Status);
            await using (var db = Context(real.Database))
            {
                var sla = await db.SlaCategorias.SingleAsync();
                Chamado Novo(string code, int idadeMinutos)
                {
                    // Relogio controlado apenas de objetos novos, ainda nao persistidos, no banco descartavel.
                    var criado = DateTime.UtcNow.AddMinutes(-idadeMinutos);
                    var c = Chamado.Criar(code, 61001, 71001, sla, sla.Produto, sla.Categoria, code);
                    c.AtribuirAgente(62001, criado);
                    db.Entry(c).Property(x => x.CriadoEm).CurrentValue = criado;
                    db.Entry(c).Property(x => x.SlaPrazoResposta).CurrentValue = criado.AddMinutes(60);
                    db.Entry(c).Property(x => x.SlaPrazo).CurrentValue = criado.AddMinutes(480);
                    c.AdicionarInteracao(61001, TipoInteracao.Publica, "Abertura", criado, false);
                    db.Chamados.Add(c);
                    return c;
                }
                Novo("SLA41-PENDENTE", 0);
                var cumprido = Novo("SLA41-CUMPRIDO", 2880);
                cumprido.AdicionarInteracao(62001, TipoInteracao.Publica, "Resposta", cumprido.CriadoEm.AddMinutes(30), true);
                cumprido.AdicionarInteracao(62001, TipoInteracao.NotaInterna, "Somente equipe", cumprido.CriadoEm.AddMinutes(40), false);
                cumprido.MudarStatus(StatusChamado.Resolvido, cumprido.CriadoEm.AddMinutes(120), 62001);
                var violado = Novo("SLA41-VIOLADO", 2880);
                violado.AdicionarInteracao(62001, TipoInteracao.Publica, "Resposta atrasada", violado.CriadoEm.AddMinutes(61), true);
                violado.MudarStatus(StatusChamado.Resolvido, violado.CriadoEm.AddMinutes(481), 62001);
                violado.MudarStatus(StatusChamado.Fechado, violado.CriadoEm.AddMinutes(482), 62001);
                violado.MudarStatus(StatusChamado.Aberto, violado.CriadoEm.AddMinutes(483), 62001);
                violado.MudarStatus(StatusChamado.Resolvido, violado.CriadoEm.AddMinutes(500), 62001);
                var incompleto = Novo("SLA41-INDETERMINADO", 2880);
                db.Entry(incompleto).Property(c => c.HistoricoSlaCompleto).CurrentValue = false;
                var direto = Novo("SLA41-FECHAMENTO", 2880);
                direto.MudarStatus(StatusChamado.Fechado, direto.CriadoEm.AddMinutes(10), 62001);
                var semPrazo = Novo("SLA41-SEM-PRAZO", 0);
                db.Entry(semPrazo).Property(c => c.SlaPrazoResposta).CurrentValue = null;
                var outra = GrupoEmpresa.Criar("Outra empresa de validacao");
                db.GrupoEmpresas.Add(outra);
                await db.SaveChangesAsync();
                var outroCliente = Usuario.Criar("Outro cliente", "outro@validacao.invalid", outra.Id, PapelUsuario.Cliente);
                db.Usuarios.Add(outroCliente);
                await db.SaveChangesAsync();
                db.Chamados.Add(Chamado.Criar("SLA41-OUTRA-EMPRESA", outroCliente.Id, outra.Id, sla, sla.Produto, sla.Categoria, "Outro grupo"));
                await db.SaveChangesAsync();
            }
            using var client = real.Application!.CreateClient();
            var lista = await Enviar(real, client, HttpMethod.Get, "/api/chamados", equipe: false);
            Assert.Equal(HttpStatusCode.OK, lista.Status);
            Assert.DoesNotContain(lista.Body.EnumerateArray(), c => c.GetProperty("codigoPublico").GetString() == "SLA41-OUTRA-EMPRESA");
            foreach (var (code, estado) in new[] { ("SLA41-PENDENTE", "Pendente"), ("SLA41-CUMPRIDO", "Cumprido"), ("SLA41-VIOLADO", "Violado"), ("SLA41-INDETERMINADO", "Indeterminado") })
            {
                var detalhe = await Enviar(real, client, HttpMethod.Get, $"/api/chamados/{code}", equipe: false);
                Assert.Equal(HttpStatusCode.OK, detalhe.Status);
                var sla = detalhe.Body.GetProperty("chamado").GetProperty("apuracaoSla");
                var resumo = Assert.Single(lista.Body.EnumerateArray(), c => c.GetProperty("codigoPublico").GetString() == code).GetProperty("apuracaoSla");
                foreach (var tipo in new[] { "resposta", "resolucao" })
                {
                    Assert.Equal(estado, sla.GetProperty(tipo).GetProperty("estado").GetString());
                    Assert.Equal(estado, resumo.GetProperty(tipo).GetProperty("estado").GetString());
                }
                Assert.DoesNotContain(detalhe.Body.GetProperty("interacoes").EnumerateArray(), i => i.GetProperty("tipo").GetString() == "NotaInterna");
                if (code == "SLA41-VIOLADO")
                {
                    Assert.Equal(2, sla.GetProperty("ciclos").GetArrayLength());
                    Assert.Equal(60, sla.GetProperty("resolucao").GetProperty("atrasoSegundos").GetDouble());
                }
            }
            var equipe = await Enviar(real, client, HttpMethod.Get, "/api/chamados/SLA41-CUMPRIDO");
            Assert.Contains(equipe.Body.GetProperty("interacoes").EnumerateArray(), i => i.GetProperty("tipo").GetString() == "NotaInterna");
            Assert.Equal(HttpStatusCode.NotFound, (await Enviar(real, client, HttpMethod.Get, "/api/chamados/SLA41-OUTRA-EMPRESA", equipe: false)).Status);
            var fechado = await Enviar(real, client, HttpMethod.Get, "/api/chamados/SLA41-FECHAMENTO", equipe: false);
            Assert.Equal("Indeterminado", fechado.Body.GetProperty("chamado").GetProperty("apuracaoSla").GetProperty("resolucao").GetProperty("estado").GetString());
            var ausente = await Enviar(real, client, HttpMethod.Get, "/api/chamados/SLA41-SEM-PRAZO", equipe: false);
            Assert.Equal("Indeterminado", ausente.Body.GetProperty("chamado").GetProperty("apuracaoSla").GetProperty("resposta").GetProperty("estado").GetString());
        }
        finally { await real.Stop(); }
    }

    private static async Task<(HttpStatusCode Status, JsonElement Body)> Enviar(SlaRf06Case real, HttpClient client,
        HttpMethod method, string path, object? payload = null, bool equipe = true)
    {
        using var request = new HttpRequestMessage(method, path);
        if (payload is not null) request.Content = JsonContent.Create(payload);
        real.Application!.Authenticate(request, equipe);
        if (!equipe)
        {
            request.Headers.Add("X-Portal-User-Id", "61001");
            request.Headers.Add("X-Portal-Group-Id", "71001");
        }
        using var response = await client.SendAsync(request);
        return (response.StatusCode, await response.Content.ReadFromJsonAsync<JsonElement>());
    }

    private sealed class CurrentUser(int id, int grupo) : ICurrentUser
    {
        public bool IsAutenticado => true;
        public PortalUserContext UsuarioAtual => new(id, grupo, "qa", "qa", "qa@example.invalid", "QA", "QA", PapelUsuario.Cliente);
    }
    private sealed class Contador : DbCommandInterceptor
    {
        public int Leituras;
        public override ValueTask<InterceptionResult<DbDataReader>> ReaderExecutingAsync(DbCommand command,
            CommandEventData eventData, InterceptionResult<DbDataReader> result, CancellationToken cancellationToken = default)
        {
            Leituras++;
            return ValueTask.FromResult(result);
        }
    }
}
