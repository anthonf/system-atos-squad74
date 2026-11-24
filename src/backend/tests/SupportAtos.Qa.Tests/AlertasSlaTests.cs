using System.Data.Common;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using SupportAtos.Application.DTOs;
using SupportAtos.Application.Services;
using SupportAtos.Domain.Entities;
using SupportAtos.Domain.Enums;
using SupportAtos.Infrastructure.Persistence;
using SupportAtos.Infrastructure.Repositories;

namespace SupportAtos.Qa.Tests;

[Collection("QA isolado")]
public sealed class AlertasSlaTests(QaPostgres postgres)
{
    [Theory]
    [InlineData(DimensaoSla.Resposta, -1201, null)]
    [InlineData(DimensaoSla.Resposta, -1200, NivelAlertaSla.Preventivo)]
    [InlineData(DimensaoSla.Resposta, 0, NivelAlertaSla.Preventivo)]
    [InlineData(DimensaoSla.Resposta, 1, NivelAlertaSla.Estouro)]
    [InlineData(DimensaoSla.Resolucao, -2401, null)]
    [InlineData(DimensaoSla.Resolucao, -2400, NivelAlertaSla.Preventivo)]
    [InlineData(DimensaoSla.Resolucao, 0, NivelAlertaSla.Preventivo)]
    [InlineData(DimensaoSla.Resolucao, 1, NivelAlertaSla.Estouro)]
    public async Task Fronteiras20PorCentoEVencimento_UsamPrazoOriginal(DimensaoSla dimensao, int segundos, NivelAlertaSla? nivel)
    {
        await using var cenario = await NovoCenario();
        var chamado = await cenario.Ler();
        // Configuracao atual nao pode substituir os prazos congelados na abertura.
        await using (var db = cenario.Context())
        {
            (await db.SlaCategorias.SingleAsync()).AlterarTempos(500, 1000);
            await db.SaveChangesAsync();
        }
        var prazo = dimensao == DimensaoSla.Resposta ? chamado.SlaPrazoResposta!.Value : chamado.SlaPrazo;
        await cenario.Avaliar(prazo.AddSeconds(segundos));
        await using var verify = cenario.Context();
        var alertas = await verify.AlertasSla.Where(a => a.Dimensao == dimensao).ToListAsync();
        if (nivel is null) Assert.Empty(alertas);
        else
        {
            var alerta = Assert.Single(alertas);
            Assert.Equal(nivel, alerta.Nivel);
            Assert.Equal(prazo, alerta.Prazo);
            Assert.Equal(prazo.AddSeconds(segundos), alerta.AvaliadoEm);
            Assert.Equal(DateTimeKind.Utc, alerta.AvaliadoEm.Kind);
        }
    }

    [Theory]
    [InlineData("resolvido")]
    [InlineData("fechado")]
    [InlineData("reaberto")]
    [InlineData("resposta-tardia")]
    [InlineData("resposta-cumprida")]
    [InlineData("reaberto-cumprido")]
    [InlineData("legado")]
    [InlineData("resolucao-indeterminada")]
    [InlineData("prazo-ausente")]
    [InlineData("aguardando")]
    [InlineData("reaberto-sem-resolucao")]
    public async Task EstadosEEvidencias_NaoTransformamHistoricoEmCobranca(string situacao)
    {
        await using var cenario = await NovoCenario();
        var original = await cenario.Ler();
        var agora = original.SlaPrazo.AddMinutes(10);
        await using (var db = cenario.Context())
        {
            var chamado = await db.Chamados.SingleAsync();
            if (situacao is "resolvido" or "reaberto" or "reaberto-cumprido")
            {
                chamado.AdicionarInteracao(cenario.AgenteId, TipoInteracao.Publica, "Resposta sintetica",
                    chamado.SlaPrazoResposta!.Value.AddSeconds(situacao == "reaberto-cumprido" ? 0 : 1), true);
                chamado.MudarStatus(StatusChamado.Resolvido, chamado.SlaPrazo.AddSeconds(situacao == "reaberto-cumprido" ? 0 : 1), cenario.AgenteId);
                if (situacao.StartsWith("reaberto")) chamado.MudarStatus(StatusChamado.Aberto, chamado.SlaPrazo.AddMinutes(1), cenario.AgenteId);
            }
            if (situacao is "fechado" or "reaberto-sem-resolucao")
            {
                chamado.MudarStatus(StatusChamado.Fechado, chamado.CriadoEm.AddMinutes(1), cenario.AgenteId);
                if (situacao == "reaberto-sem-resolucao") chamado.MudarStatus(StatusChamado.Aberto, chamado.CriadoEm.AddMinutes(2), cenario.AgenteId);
            }
            if (situacao is "resposta-tardia" or "resposta-cumprida") chamado.AdicionarInteracao(cenario.AgenteId, TipoInteracao.Publica,
                "Resposta sintetica", chamado.SlaPrazoResposta!.Value.AddSeconds(situacao == "resposta-cumprida" ? 0 : 1), true);
            if (situacao == "aguardando") chamado.MudarStatus(StatusChamado.AguardandoCliente, chamado.CriadoEm.AddMinutes(1), cenario.AgenteId);
            await db.SaveChangesAsync();
            // Simulacoes de dados legados/inconsistentes, exclusivamente no banco descartavel.
            if (situacao == "legado") await db.Database.ExecuteSqlRawAsync("UPDATE chamado SET historico_sla_completo = false");
            if (situacao == "resolucao-indeterminada") await db.Database.ExecuteSqlRawAsync("UPDATE chamado SET status = 'EmAndamento'");
            if (situacao == "prazo-ausente") await db.Database.ExecuteSqlRawAsync("UPDATE chamado SET sla_prazo_resposta = NULL");
        }
        await cenario.Avaliar(agora);
        await using var verify = cenario.Context();
        var alertas = await verify.AlertasSla.ToListAsync();
        if (situacao is "resolvido" or "fechado" or "reaberto" or "reaberto-cumprido" or "legado") Assert.Empty(alertas);
        else if (situacao is "resposta-tardia" or "resposta-cumprida" or "prazo-ausente") Assert.Equal(DimensaoSla.Resolucao, Assert.Single(alertas).Dimensao);
        else if (situacao == "resolucao-indeterminada") Assert.Equal(DimensaoSla.Resposta, Assert.Single(alertas).Dimensao);
        else Assert.Equal(2, alertas.Count);
        if (situacao == "reaberto")
        {
            var chamado = await new ChamadoRepository(verify).GetByCodigoPublicoComHistoricoAsync(original.CodigoPublico);
            var apurado = CalculadorSla.Calcular(chamado!, agora);
            Assert.Equal(EstadoSla.Violado, apurado.Resposta.Estado);
            Assert.Equal(EstadoSla.Violado, apurado.Resolucao.Estado);
            Assert.Equal(original.SlaPrazo, chamado!.SlaPrazo);
            Assert.Equal(2, apurado.Ciclos.Count);
        }
    }

    [Fact]
    public async Task ReexecucaoEmNovosContextos_PreservaEventosEntregasEChamado()
    {
        await using var cenario = await NovoCenario();
        var original = await cenario.Ler();
        Assert.Equal(1, (await cenario.Avaliar(original.CriadoEm.AddMinutes(80))).AlertasCriados);
        Assert.Equal(0, (await cenario.Avaliar(original.CriadoEm.AddMinutes(90))).AlertasCriados);
        Assert.Equal(2, (await cenario.Avaliar(original.CriadoEm.AddMinutes(160))).AlertasCriados);
        Assert.Equal(1, (await cenario.Avaliar(original.SlaPrazo.AddSeconds(1))).AlertasCriados);
        await using var before = cenario.Context();
        var ids = await before.AlertasSla.OrderBy(a => a.Id).Select(a => a.Id).ToListAsync();
        var entregasIds = await before.EntregasAlertaSla.OrderBy(e => e.Id).Select(e => e.Id).ToListAsync();
        Assert.Equal(0, (await cenario.Avaliar(original.SlaPrazo.AddDays(1))).AlertasCriados);
        await using var after = cenario.Context();
        Assert.Equal(ids, await after.AlertasSla.OrderBy(a => a.Id).Select(a => a.Id).ToListAsync());
        Assert.Equal(entregasIds, await after.EntregasAlertaSla.OrderBy(e => e.Id).Select(e => e.Id).ToListAsync());
        var chamado = await after.Chamados.SingleAsync();
        Assert.Equal(original.AtualizadoEm, chamado.AtualizadoEm);
        Assert.Equal(original.Status, chamado.Status);
        Assert.Equal(original.SlaPrazo, chamado.SlaPrazo);
        Assert.Empty(await after.LogsAuditoria.ToListAsync());
        Assert.Empty(await after.Interacoes.ToListAsync());
        Assert.All(await after.EntregasAlertaSla.ToListAsync(), e =>
        {
            Assert.Equal(StatusEntregaAlertaSla.Pendente, e.Status);
            Assert.Equal(0, e.Tentativas);
            Assert.Null(e.TokenReserva);
            Assert.Null(e.EnviadaEm);
        });
        // Concluir e reabrir nao apaga alertas nem cria outra ocorrencia do SLA original.
        chamado.AdicionarInteracao(cenario.AgenteId, TipoInteracao.Publica, "Resposta sintetica",
            original.SlaPrazo.AddDays(1), true);
        chamado.MudarStatus(StatusChamado.Resolvido, original.SlaPrazo.AddDays(1), cenario.AgenteId);
        await after.SaveChangesAsync();
        Assert.Equal(0, (await cenario.Avaliar(original.SlaPrazo.AddDays(2))).AlertasCriados);
        chamado.MudarStatus(StatusChamado.Aberto, original.SlaPrazo.AddDays(2), cenario.AgenteId);
        await after.SaveChangesAsync();
        Assert.Equal(0, (await cenario.Avaliar(original.SlaPrazo.AddDays(3))).AlertasCriados);
        Assert.Equal(ids, await after.AlertasSla.OrderBy(a => a.Id).Select(a => a.Id).ToListAsync());
        Assert.Equal(entregasIds, await after.EntregasAlertaSla.OrderBy(e => e.Id).Select(e => e.Id).ToListAsync());
    }

    [Theory]
    [InlineData("agente", 3)]
    [InlineData("sem-agente", 2)]
    [InlineData("supervisor", 2)]
    [InlineData("cliente", 2)]
    public async Task Destinatarios_CanaisSeparadosSemDuplicarSupervisorOuNotificarCliente(string atribuicao, int quantidade)
    {
        await using var cenario = await NovoCenario();
        await using (var db = cenario.Context())
        {
            var chamado = await db.Chamados.SingleAsync();
            chamado.AtribuirAgente(atribuicao switch
            {
                "sem-agente" => null, "supervisor" => cenario.SupervisorId,
                "cliente" => cenario.ClienteId, _ => cenario.AgenteId
            }, chamado.CriadoEm.AddSeconds(1));
            await db.SaveChangesAsync();
        }
        var original = await cenario.Ler();
        await cenario.Avaliar(original.CriadoEm.AddMinutes(80));
        await using var verify = cenario.Context();
        var entregas = await verify.EntregasAlertaSla.ToListAsync();
        Assert.Equal(quantidade * 2, entregas.Count);
        Assert.Equal(quantidade, entregas.Count(e => e.Canal == CanalAlertaSla.Painel));
        Assert.Equal(quantidade, entregas.Count(e => e.Canal == CanalAlertaSla.Email));
        Assert.Contains(entregas, e => e.DestinatarioId == cenario.SupervisorId);
        Assert.Contains(entregas, e => e.DestinatarioId == cenario.OutroSupervisorId);
        Assert.DoesNotContain(entregas, e => e.DestinatarioId == cenario.ClienteId || e.DestinatarioId == cenario.AdminId);
    }

    [Fact]
    public async Task ConcorrenciaPostgreSql_OitoAvaliadoresPersistemUmaUnicaOcorrenciaPorChave()
    {
        await using var cenario = await NovoCenario();
        var original = await cenario.Ler();
        // Todos leem antes de qualquer escrita: o teste nao depende do escalonamento do runner.
        var lotes = new List<LoteMonitoramentoSla>();
        for (var i = 0; i < 8; i++)
        {
            await using var db = cenario.Context();
            lotes.Add(await new MonitoramentoSlaRepository(db).ObterLoteAsync(0, 200, default));
        }
        var inicio = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var tasks = lotes.Select(async lote =>
        {
            await using var db = cenario.Context();
            var dados = lote.Chamados.Single();
            var registros = Enum.GetValues<DimensaoSla>().Select(d => new RegistroAlertaSla(
                AlertaSla.Criar(dados.Id, d, NivelAlertaSla.Estouro,
                    d == DimensaoSla.Resposta ? dados.SlaPrazoResposta!.Value : dados.SlaPrazo,
                    original.SlaPrazo.AddSeconds(1), [cenario.AgenteId, cenario.SupervisorId, cenario.OutroSupervisorId]),
                dados.AtualizadoEm, dados.AgenteId)).ToArray();
            await inicio.Task;
            return await new MonitoramentoSlaRepository(db).RegistrarAsync(registros, default);
        }).ToArray();
        inicio.SetResult();
        Assert.Equal(2, (await Task.WhenAll(tasks)).Sum());
        await using var verify = cenario.Context();
        Assert.Equal(2, await verify.AlertasSla.CountAsync());
        Assert.Equal(12, await verify.EntregasAlertaSla.CountAsync());
        // A constraint tambem protege gravacoes EF fora do caminho de upsert.
        verify.AlertasSla.Add(AlertaSla.Criar(original.Id, DimensaoSla.Resposta, NivelAlertaSla.Estouro,
            original.SlaPrazoResposta!.Value, original.SlaPrazo.AddDays(1), []));
        var error = await Assert.ThrowsAsync<DbUpdateException>(() => verify.SaveChangesAsync());
        Assert.Equal(PostgresErrorCodes.UniqueViolation, Assert.IsType<PostgresException>(error.InnerException).SqlState);
        await using var outra = cenario.Context();
        var entrega = await outra.EntregasAlertaSla.FirstAsync();
        outra.EntregasAlertaSla.Add(EntregaAlertaSla.Criar(entrega.AlertaSlaId, entrega.DestinatarioId, entrega.Canal, original.SlaPrazo));
        var duplicacao = await Assert.ThrowsAsync<DbUpdateException>(() => outra.SaveChangesAsync());
        Assert.Equal(PostgresErrorCodes.UniqueViolation, Assert.IsType<PostgresException>(duplicacao.InnerException).SqlState);
    }

    [Fact]
    public async Task AlteracaoEntreLeituraEGravacao_AdiaSnapshotObsoletoSemGerarAlerta()
    {
        await using var cenario = await NovoCenario();
        await using var leitura = cenario.Context();
        var lote = await new MonitoramentoSlaRepository(leitura).ObterLoteAsync(0, 200, default);
        var antigo = lote.Chamados.Single();
        await using (var escrita = cenario.Context())
        {
            var chamado = await escrita.Chamados.SingleAsync();
            chamado.MudarStatus(StatusChamado.Resolvido, chamado.SlaPrazo, cenario.AgenteId);
            await escrita.SaveChangesAsync();
        }
        var registro = new RegistroAlertaSla(AlertaSla.Criar(antigo.Id, DimensaoSla.Resolucao,
            NivelAlertaSla.Estouro, antigo.SlaPrazo, antigo.SlaPrazo.AddSeconds(1), [cenario.SupervisorId]), antigo.AtualizadoEm, antigo.AgenteId);
        Assert.Equal(0, await new MonitoramentoSlaRepository(leitura).RegistrarAsync([registro], default));
        Assert.Empty(await leitura.AlertasSla.ToListAsync());
        Assert.Empty(await leitura.EntregasAlertaSla.ToListAsync());
    }

    [Fact]
    public async Task LotesComCursor_EvidenciasSemNMaisUm()
    {
        await using var cenario = await NovoCenario();
        await using (var db = cenario.Context())
        {
            var sla = await db.SlaCategorias.SingleAsync();
            var grupo = await db.GrupoEmpresas.SingleAsync();
            for (var i = 0; i < 6; i++) db.Chamados.Add(Chamado.Criar("SA-LOTE-" + i,
                cenario.ClienteId, grupo.Id, sla, "QA", "SLA", "Sintetico"));
            await db.SaveChangesAsync();
        }
        var contador = new ContadorLeituras();
        await using var read = cenario.Context(contador);
        var repository = new MonitoramentoSlaRepository(read);
        var lote = await repository.ObterLoteAsync(0, 3, default);
        Assert.Equal(4, contador.Quantidade); // chamados + interacoes + transicoes + supervisores
        Assert.Equal(3, lote.Chamados.Count);
        var ids = new List<int>();
        var cursor = 0;
        while (true)
        {
            var resultado = await new MonitoramentoSlaService(repository, new Relogio(DateTime.UtcNow.AddDays(1))).AvaliarLoteAsync(cursor, 3);
            if (resultado.Avaliados == 0) break;
            Assert.True(resultado.ProximoId > cursor);
            cursor = resultado.ProximoId;
            ids.AddRange((await read.AlertasSla.Where(a => a.Dimensao == DimensaoSla.Resposta).Select(a => a.ChamadoId).ToListAsync()).Except(ids));
        }
        Assert.Equal(7, ids.Count);
        Assert.Equal(14, await read.AlertasSla.CountAsync());
        Assert.False(read.Database.HasPendingModelChanges());
    }

    [Fact]
    public async Task ReservasConcorrentes_SeparacaoDeCanalExpiracaoRetryETokenAntigo()
    {
        await using var cenario = await NovoCenario();
        var original = await cenario.Ler();
        var agora = original.CriadoEm.AddMinutes(80);
        await cenario.Avaliar(agora);
        async Task<IReadOnlyList<EntregaAlertaSla>> Reservar(DateTime instante, CanalAlertaSla canal = CanalAlertaSla.Email, int max = 5)
        {
            await using var db = cenario.Context();
            await db.Database.OpenConnectionAsync();
            await db.Database.ExecuteSqlRawAsync("SET TIME ZONE 'America/Sao_Paulo'");
            return await new ControleEntregasSlaService(new EntregaAlertaSlaRepository(db), new Relogio(instante))
                .ReservarAsync(canal, maxTentativas: max);
        }
        var concorrentes = await Task.WhenAll(Enumerable.Range(0, 6).Select(_ => Reservar(agora)));
        var primeiras = concorrentes.SelectMany(e => e).ToArray();
        Assert.Equal(3, primeiras.Length);
        Assert.Equal(3, primeiras.Select(e => e.Id).Distinct().Count());
        Assert.All(primeiras, e => { Assert.Equal(1, e.Tentativas); Assert.NotNull(e.TokenReserva); });
        Assert.Empty(await Reservar(agora.AddMinutes(4)));
        Assert.Equal(3, (await Reservar(agora, CanalAlertaSla.Painel)).Count);
        var novas = await Reservar(agora.AddMinutes(5));
        Assert.Equal(3, novas.Count);
        Assert.All(novas, e => { Assert.Equal(2, e.Tentativas); Assert.NotEqual(primeiras.Single(p => p.Id == e.Id).TokenReserva, e.TokenReserva); });
        await using var retorno = cenario.Context();
        var controle = new ControleEntregasSlaService(new EntregaAlertaSlaRepository(retorno), new Relogio(agora.AddMinutes(6)));
        var enviada = novas[0];
        Assert.False(await controle.ConfirmarAsync(enviada.Id, primeiras.Single(p => p.Id == enviada.Id).TokenReserva!.Value));
        Assert.True(await controle.ConfirmarAsync(enviada.Id, enviada.TokenReserva!.Value));
        Assert.True(await controle.ConfirmarAsync(enviada.Id, enviada.TokenReserva.Value));
        Assert.False(await controle.RegistrarFalhaAsync(enviada.Id, enviada.TokenReserva.Value, TimeSpan.FromMinutes(1)));
        var falha = novas[1];
        Assert.True(await controle.RegistrarFalhaAsync(falha.Id, falha.TokenReserva!.Value, TimeSpan.FromMinutes(1)));
        Assert.True(await controle.RegistrarFalhaAsync(falha.Id, falha.TokenReserva.Value, TimeSpan.FromMinutes(1)));
        Assert.Empty(await Reservar(agora.AddMinutes(6)));
        Assert.Single(await Reservar(agora.AddMinutes(7)));
        Assert.Empty(await Reservar(agora.AddMinutes(20), max: 2));
        var persistida = await retorno.EntregasAlertaSla.AsNoTracking().SingleAsync(e => e.Id == enviada.Id);
        Assert.Equal(StatusEntregaAlertaSla.Enviada, persistida.Status);
        Assert.Equal(agora.AddMinutes(6), persistida.EnviadaEm);
    }

    [Fact]
    public async Task StartupProducao_NaoAplicaMigrationsNemSeed()
    {
        var database = await postgres.CreateDatabase();
        try
        {
            await using var app = new SlaRf06Application(postgres.Connection(database), "Production");
            using var client = app.CreateClient();
            Assert.Equal(System.Net.HttpStatusCode.OK, (await client.GetAsync("https://localhost/health")).StatusCode);
            using var scope = app.Services.CreateScope();
            Assert.NotNull(scope.ServiceProvider.GetRequiredService<MonitoramentoSlaService>());
            Assert.NotNull(scope.ServiceProvider.GetRequiredService<ControleEntregasSlaService>());
            await using var db = Context(database);
            Assert.Empty(await db.Database.GetAppliedMigrationsAsync());
            await using var connection = new NpgsqlConnection(postgres.Connection(database));
            await connection.OpenAsync();
            await using var command = new NpgsqlCommand("SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public'", connection);
            Assert.Equal(0L, Convert.ToInt64(await command.ExecuteScalarAsync()));
        }
        finally { await postgres.DropDatabase(database); }
    }

    [Fact]
    public async Task MigrationAditiva_NaoModificaChamadosEHistoricoExistentes()
    {
        var database = await postgres.CreateDatabase();
        try
        {
            await using var db = Context(database);
            var migrator = db.GetService<IMigrator>();
            var anterior = db.Database.GetMigrations().TakeWhile(m => !m.EndsWith("AdicionarAlertasSla")).Last();
            await migrator.MigrateAsync(anterior);
            var grupo = GrupoEmpresa.Criar("QA");
            var cliente = Usuario.Criar("QA", "qa@teste.invalid", null, PapelUsuario.Admin);
            var sla = SlaCategoria.Criar("QA", "SLA", Prioridade.Media, 100, 200);
            // A fixture deve usar o schema histórico, sem colunas introduzidas por migrations futuras.
            db.AddRange(grupo, cliente);
            await db.SaveChangesAsync();
            await db.Database.ExecuteSqlRawAsync("""
                INSERT INTO sla_config (id, produto, categoria, prioridade, tempo_resposta_min, tempo_resolucao_min, ativo)
                VALUES (900001, 'QA', 'SLA', 'Media', 100, 200, true)
                """);
            db.Entry(sla).Property(s => s.Id).CurrentValue = 900001;
            var chamado = Chamado.Criar("SA-PRESERVA", cliente.Id, grupo.Id, sla, "QA", "SLA", "Sintetico");
            db.Chamados.Add(chamado);
            await db.SaveChangesAsync();
            await db.Database.ExecuteSqlInterpolatedAsync($"""
                UPDATE chamado SET status = 'EmAndamento', atualizado_em = criado_em + interval '1 second' WHERE id = {chamado.Id};
                INSERT INTO log_auditoria (chamado_id, usuario_id, acao, campo_alterado, valor_anterior, valor_novo, criado_em)
                SELECT id, {cliente.Id}, 'StatusAlterado', 'status', 'Aberto', 'EmAndamento', atualizado_em FROM chamado WHERE id = {chamado.Id}
                """);
            var antes = await db.Chamados.AsNoTracking().SingleAsync();
            await migrator.MigrateAsync();
            var depois = await db.Chamados.AsNoTracking().SingleAsync();
            Assert.Equal(antes.AtualizadoEm, depois.AtualizadoEm);
            Assert.Equal(antes.SlaPrazoResposta, depois.SlaPrazoResposta);
            Assert.Equal(antes.SlaPrazo, depois.SlaPrazo);
            Assert.Equal(antes.Status, depois.Status);
            Assert.True(depois.HistoricoSlaCompleto);
            Assert.Single(await db.LogsAuditoria.AsNoTracking().ToListAsync());
            Assert.Empty(await db.AlertasSla.ToListAsync());
            Assert.Empty(await db.EntregasAlertaSla.ToListAsync());
            Assert.False(db.Database.HasPendingModelChanges());
        }
        finally { await postgres.DropDatabase(database); }
    }

    private SupportAtosDbContext Context(string database, DbCommandInterceptor? interceptor = null)
    {
        var options = new DbContextOptionsBuilder<SupportAtosDbContext>().UseNpgsql(postgres.Connection(database));
        if (interceptor is not null) options.AddInterceptors(interceptor);
        return new(options.Options);
    }

    private async Task<Cenario> NovoCenario()
    {
        var database = await postgres.CreateDatabase();
        var cenario = new Cenario(this, database);
        try
        {
            await using var db = cenario.Context();
            await db.Database.MigrateAsync();
            var grupo = GrupoEmpresa.Criar("QA");
            var agente = Usuario.Criar("Agente QA", "agente@teste.invalid", null, PapelUsuario.Agente);
            var supervisor = Usuario.Criar("Supervisor QA", "supervisor@teste.invalid", null, PapelUsuario.Supervisor);
            var outro = Usuario.Criar("Outro supervisor QA", "outro@teste.invalid", null, PapelUsuario.Supervisor);
            var admin = Usuario.Criar("Admin QA", "admin@teste.invalid", null, PapelUsuario.Admin);
            var sla = SlaCategoria.Criar("QA", "SLA", Prioridade.Media, 100, 200);
            db.AddRange(grupo, agente, supervisor, outro, admin, sla);
            await db.SaveChangesAsync();
            var cliente = Usuario.Criar("Cliente QA", "cliente@teste.invalid", grupo.Id, PapelUsuario.Cliente);
            db.Usuarios.Add(cliente);
            await db.SaveChangesAsync();
            var chamado = Chamado.Criar("SA-ALERTA", cliente.Id, grupo.Id, sla, "QA", "SLA", "Sintetico");
            chamado.AtribuirAgente(agente.Id, chamado.CriadoEm);
            db.Chamados.Add(chamado);
            await db.SaveChangesAsync();
            cenario.AgenteId = agente.Id; cenario.SupervisorId = supervisor.Id; cenario.OutroSupervisorId = outro.Id;
            cenario.ClienteId = cliente.Id; cenario.AdminId = admin.Id;
            return cenario;
        }
        catch { await cenario.DisposeAsync(); throw; }
    }

    private Task Descartar(string database) => postgres.DropDatabase(database);

    private sealed class Cenario(AlertasSlaTests owner, string database) : IAsyncDisposable
    {
        public int AgenteId, SupervisorId, OutroSupervisorId, ClienteId, AdminId;
        public SupportAtosDbContext Context(DbCommandInterceptor? interceptor = null) => owner.Context(database, interceptor);
        public async Task<Chamado> Ler() { await using var db = Context(); return await db.Chamados.AsNoTracking().SingleAsync(); }
        public async Task<ResultadoMonitoramentoSla> Avaliar(DateTime agora)
        {
            await using var db = Context();
            return await new MonitoramentoSlaService(new MonitoramentoSlaRepository(db), new Relogio(agora)).AvaliarLoteAsync();
        }
        public ValueTask DisposeAsync() => new(owner.Descartar(database));
    }

    private sealed class Relogio(DateTime agora) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => new(agora);
    }

    private sealed class ContadorLeituras : DbCommandInterceptor
    {
        public int Quantidade;
        public override ValueTask<InterceptionResult<DbDataReader>> ReaderExecutingAsync(DbCommand command,
            CommandEventData eventData, InterceptionResult<DbDataReader> result, CancellationToken cancellationToken = default)
        {
            Quantidade++;
            return base.ReaderExecutingAsync(command, eventData, result, cancellationToken);
        }
    }
}
