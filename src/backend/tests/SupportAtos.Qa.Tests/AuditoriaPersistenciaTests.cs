using Microsoft.EntityFrameworkCore;
using SupportAtos.Application.Abstractions;
using SupportAtos.Application.DTOs;
using SupportAtos.Application.Exceptions;
using SupportAtos.Application.Ports;
using SupportAtos.Application.UseCases;
using SupportAtos.Domain.Entities;
using SupportAtos.Domain.Enums;
using SupportAtos.Infrastructure.Persistence;
using SupportAtos.Infrastructure.Repositories;

namespace SupportAtos.Qa.Tests;

[Collection("QA isolado")]
public sealed class AuditoriaPersistenciaTests(QaPostgres postgres)
{
    private SupportAtosDbContext Context(string database) => new(new DbContextOptionsBuilder<SupportAtosDbContext>()
        .UseNpgsql(postgres.Connection(database)).Options);

    [Fact]
    public async Task Historico_RecuperaTransicaoAutomaticaEDoisCiclosEmNovoContexto()
    {
        var real = new SlaRf06Case(postgres);
        try
        {
            await real.Start();
            var aberto = await real.Open();
            Assert.Equal(201, aberto.Status);
            var code = aberto.Body.GetProperty("codigoPublico").GetString()!;
            Assert.Equal(201, (await real.Interact(code)).Status);
            foreach (var status in new[] { "Resolvido", "Fechado", "Aberto", "EmAndamento", "Resolvido", "Fechado", "Aberto" })
                Assert.Equal(200, (await real.Status(code, status)).Status);

            // Toda a reconstrucao vem do banco final, por um contexto independente.
            await using var db = Context(real.Database);
            var chamado = await new ChamadoRepository(db).GetByCodigoPublicoComHistoricoAsync(code);
            Assert.NotNull(chamado);
            var logs = chamado.LogsAuditoria.ToArray();
            Assert.Equal(new[] { "Aberto", "EmAndamento", "Resolvido", "Fechado", "Aberto", "EmAndamento", "Resolvido", "Fechado" }, logs.Select(l => l.ValorAnterior));
            Assert.Equal(new[] { "EmAndamento", "Resolvido", "Fechado", "Aberto", "EmAndamento", "Resolvido", "Fechado", "Aberto" }, logs.Select(l => l.ValorNovo));
            Assert.All(logs, log =>
            {
                Assert.True(log.Id > 0);
                Assert.Equal(chamado.Id, log.ChamadoId);
                Assert.Equal(62001, log.UsuarioId);
                Assert.Equal("StatusAlterado", log.Acao);
                Assert.Equal("status", log.CampoAlterado);
                Assert.Equal(DateTimeKind.Utc, log.Data.Kind);
            });
            Assert.Equal(logs.OrderBy(l => l.Data).ThenBy(l => l.Id).Select(l => l.Id), logs.Select(l => l.Id));
            var resposta = Assert.Single(chamado.Interacoes, i => i.UsuarioId == 62001);
            Assert.Equal(resposta.CriadoEm, logs[0].Data);
            Assert.Equal(2, logs.Count(l => l.ValorNovo == "Resolvido"));
            Assert.Equal(2, logs.Count(l => l.ValorNovo == "Fechado"));
            Assert.Null(chamado.FechadoEm);
            Assert.Equal(chamado.CriadoEm.AddMinutes(60), chamado.SlaPrazoResposta);
            Assert.Equal(chamado.CriadoEm.AddMinutes(480), chamado.SlaPrazo);
            Assert.Equal(2, chamado.Interacoes.Count);
        }
        finally { await real.Stop(); }
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task FalhaNoSaveChanges_ReverteStatusLogEInteracaoSemWebhook(bool automatica)
    {
        var real = new SlaRf06Case(postgres);
        try
        {
            await real.Start();
            var aberto = await real.Open();
            Assert.Equal(201, aberto.Status);
            var code = aberto.Body.GetProperty("codigoPublico").GetString()!;
            DateTime? atualizadoAntes;
            await using (var db = Context(real.Database))
            {
                atualizadoAntes = await db.Chamados.Select(c => c.AtualizadoEm).SingleAsync();
                var repo = new ChamadoRepository(db);
                var unit = new UnitOfWork(db);
                // Executor inexistente provoca violacao real de FK no mesmo SaveChanges.
                // Supervisor isola o teste de rollback da regra de visibilidade por agente.
                var user = new CurrentUser(int.MaxValue, 71001, PapelUsuario.Supervisor);
                var webhook = new Webhook();
                if (automatica)
                    await Assert.ThrowsAsync<DbUpdateException>(() => new ResponderChamadoUseCase(user, repo, unit, webhook)
                        .Handle(code, new ResponderChamadoInput("Nao deve persistir")));
                else
                    await Assert.ThrowsAsync<DbUpdateException>(() => new MudarStatusChamadoUseCase(user, repo, unit, webhook)
                        .Handle(code, new MudarStatusInput(StatusChamado.Resolvido)));
                Assert.Equal(0, webhook.Envios);
            }
            await using var verify = Context(real.Database);
            var chamado = await new ChamadoRepository(verify).GetByCodigoPublicoComHistoricoAsync(code);
            Assert.NotNull(chamado);
            Assert.Equal(StatusChamado.Aberto, chamado.Status);
            Assert.Equal(atualizadoAntes, chamado.AtualizadoEm);
            Assert.Empty(chamado.LogsAuditoria);
            Assert.Single(chamado.Interacoes);
        }
        finally { await real.Stop(); }
    }

    [Fact]
    public async Task RejeicoesENoop_NaoGravamLogs_ClienteAutorizadoReabreComSeuExecutor()
    {
        var real = new SlaRf06Case(postgres);
        try
        {
            await real.Start();
            var aberto = await real.Open();
            Assert.Equal(201, aberto.Status);
            var code = aberto.Body.GetProperty("codigoPublico").GetString()!;
            Assert.Equal(200, (await real.Status(code, "Resolvido")).Status);
            Assert.Equal(200, (await real.Status(code, "Resolvido")).Status);
            Assert.Equal(400, (await real.Status(code, "AguardandoCliente")).Status);
            await using (var db = Context(real.Database))
            {
                var repo = new ChamadoRepository(db);
                var unit = new UnitOfWork(db);
                var webhook = new Webhook();
                var proprioGrupo = new MudarStatusChamadoUseCase(new CurrentUser(61001, 71001, PapelUsuario.Cliente), repo, unit, webhook);
                await Assert.ThrowsAsync<ForbiddenException>(() => proprioGrupo.Handle(code, new MudarStatusInput(StatusChamado.Fechado)));
                var outroGrupo = new MudarStatusChamadoUseCase(new CurrentUser(61001, 99999, PapelUsuario.Cliente), repo, unit, webhook);
                await Assert.ThrowsAsync<NotFoundException>(() => outroGrupo.Handle(code, new MudarStatusInput(StatusChamado.Aberto)));
                Assert.Equal(0, webhook.Envios);
                Assert.Single(await db.LogsAuditoria.ToListAsync());
                await proprioGrupo.Handle(code, new MudarStatusInput(StatusChamado.Aberto));
                Assert.Equal(1, webhook.Envios);
            }
            await using var verify = Context(real.Database);
            var chamado = await new ChamadoRepository(verify).GetByCodigoPublicoComHistoricoAsync(code);
            Assert.NotNull(chamado);
            Assert.Equal(2, chamado.LogsAuditoria.Count);
            var reabertura = chamado.LogsAuditoria.Last();
            Assert.Equal(61001, reabertura.UsuarioId);
            Assert.Equal("Resolvido", reabertura.ValorAnterior);
            Assert.Equal("Aberto", reabertura.ValorNovo);
        }
        finally { await real.Stop(); }
    }

    [Fact]
    public async Task AgregadoNovo_PersisteLogComFkGeradaSemInventarResolucao()
    {
        var real = new SlaRf06Case(postgres);
        try
        {
            await real.Start();
            Assert.Equal(201, (await real.Open()).Status);
            await using (var db = Context(real.Database))
            {
                var sla = await db.SlaCategorias.SingleAsync();
                var novo = Chamado.Criar("SA-NOVO-AUD", 61001, 71001, sla, sla.Produto, sla.Categoria, "Agregado novo");
                novo.MudarStatus(StatusChamado.Fechado, DateTime.UtcNow);
                db.Chamados.Add(novo);
                await db.SaveChangesAsync();
            }
            await using var verify = Context(real.Database);
            var chamado = await new ChamadoRepository(verify).GetByCodigoPublicoComHistoricoAsync("SA-NOVO-AUD");
            Assert.NotNull(chamado);
            var log = Assert.Single(chamado.LogsAuditoria);
            Assert.Equal(chamado.Id, log.ChamadoId);
            Assert.Null(log.UsuarioId);
            Assert.Equal("Aberto", log.ValorAnterior);
            Assert.Equal("Fechado", log.ValorNovo);
        }
        finally { await real.Stop(); }
    }

    private sealed class CurrentUser(int id, int grupo, PapelUsuario papel) : ICurrentUser
    {
        public bool IsAutenticado => true;
        public PortalUserContext UsuarioAtual => new(id, grupo, "qa-user", "qa-group", "qa@example.invalid", "QA", "QA", papel);
    }
    private sealed class Webhook : IWebhookDispatcher
    {
        public int Envios;
        public Task EnviarAsync(WebhookEvent evento, CancellationToken cancellationToken = default)
        {
            Envios++;
            return Task.CompletedTask;
        }
    }
}
