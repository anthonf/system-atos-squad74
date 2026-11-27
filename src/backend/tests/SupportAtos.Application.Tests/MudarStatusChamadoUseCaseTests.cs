using SupportAtos.Application.Abstractions;
using SupportAtos.Application.DTOs;
using SupportAtos.Application.Exceptions;
using SupportAtos.Application.Ports;
using SupportAtos.Application.Tests.Fakes;
using SupportAtos.Application.UseCases;
using SupportAtos.Domain.Entities;
using SupportAtos.Domain.Enums;

namespace SupportAtos.Application.Tests;

public class MudarStatusChamadoUseCaseTests
{
    private static Chamado Criar()
    {
        var chamado = Chamado.Criar("SA-AUD", 1, 1, SlaCategoria.Criar("Portal", "Login", Prioridade.Alta, 60, 480), "Portal", "Login", "Auditoria");
        chamado.SetIdForTest(1);
        // Atribuído ao agente padrão dos cenários de equipe.
        chamado.AtribuirAgente(2, DateTime.UtcNow);
        chamado.LogsAuditoria.Clear(); // Desconsidera apenas a preparação do cenário.
        return chamado;
    }

    [Fact]
    public async Task Handle_GravaEstadoELogJuntosAntesDeEnviarWebhook()
    {
        var chamado = Criar();
        var repo = new FakeChamadoRepository();
        await repo.AddAsync(chamado);
        var unit = new Unit(() =>
        {
            Assert.Equal(StatusChamado.Resolvido, chamado.Status);
            var log = Assert.Single(chamado.LogsAuditoria);
            Assert.Equal(2, log.UsuarioId);
            Assert.Equal(chamado.AtualizadoEm, log.Data);
        });
        var webhook = new Webhook(() => Assert.Equal(1, unit.Gravacoes));
        var useCase = new MudarStatusChamadoUseCase(new FakeCurrentUser { Usuario = FakeCurrentUser.ContextoPadrao with { UsuarioIdInterno = 2 } }, repo, unit, webhook);

        await useCase.Handle("SA-AUD", new MudarStatusInput(StatusChamado.Resolvido));
        Assert.Equal(1, unit.Gravacoes);
        Assert.Equal(1, webhook.Envios);
    }

    [Theory]
    [InlineData(1)]
    [InlineData(2)]
    public async Task Handle_ClienteSemPermissao_NaoRegistraNemPersiste(int grupo)
    {
        var chamado = Criar();
        var repo = new FakeChamadoRepository();
        await repo.AddAsync(chamado);
        var unit = new Unit(() => {});
        var webhook = new Webhook(() => {});
        var user = new FakeCurrentUser { Usuario = FakeCurrentUser.ContextoPadrao with { Papel = PapelUsuario.Cliente, GrupoEmpresaIdInterno = grupo } };
        var useCase = new MudarStatusChamadoUseCase(user, repo, unit, webhook);
        if (grupo == 1) await Assert.ThrowsAsync<ForbiddenException>(() => useCase.Handle("SA-AUD", new MudarStatusInput(StatusChamado.Fechado)));
        else await Assert.ThrowsAsync<NotFoundException>(() => useCase.Handle("SA-AUD", new MudarStatusInput(StatusChamado.Fechado)));
        Assert.Empty(chamado.LogsAuditoria);
        Assert.Equal(StatusChamado.Aberto, chamado.Status);
        Assert.Equal(0, unit.Gravacoes);
        Assert.Equal(0, webhook.Envios);
    }

    [Fact]
    public async Task Handle_ReaberturaPermitidaAoCliente_RegistraExecutorPreservandoResolucao()
    {
        var chamado = Criar();
        chamado.MudarStatus(StatusChamado.Resolvido, DateTime.UtcNow, 2);
        var resolucao = Assert.Single(chamado.LogsAuditoria);
        var repo = new FakeChamadoRepository();
        await repo.AddAsync(chamado);
        var useCase = new MudarStatusChamadoUseCase(new FakeCurrentUser { Usuario = FakeCurrentUser.ContextoPadrao with { Papel = PapelUsuario.Cliente } }, repo, new FakeUnitOfWork(), new Webhook(() => {}));
        await useCase.Handle("SA-AUD", new MudarStatusInput(StatusChamado.Aberto));
        Assert.Equal(2, chamado.LogsAuditoria.Count);
        Assert.Same(resolucao, chamado.LogsAuditoria.First());
        Assert.Equal(1, chamado.LogsAuditoria.Last().UsuarioId);
        Assert.Equal("Resolvido", chamado.LogsAuditoria.Last().ValorAnterior);
        Assert.Equal("Aberto", chamado.LogsAuditoria.Last().ValorNovo);
    }

    private sealed class Unit(Action verificar) : IUnitOfWork
    {
        public int Gravacoes;
        public Task<int> SaveChangesAsync(CancellationToken cancellationToken = default)
        {
            verificar();
            return Task.FromResult(++Gravacoes);
        }
    }
    private sealed class Webhook(Action verificar) : IWebhookDispatcher
    {
        public int Envios;
        public Task EnviarAsync(WebhookEvent evento, CancellationToken cancellationToken = default)
        {
            verificar();
            Envios++;
            return Task.CompletedTask;
        }
    }
}
