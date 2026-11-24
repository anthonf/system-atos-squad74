using SupportAtos.Domain.Entities;
using SupportAtos.Domain.Enums;
using SupportAtos.Domain.Exceptions;

namespace SupportAtos.Application.Tests;

public class ChamadoAuditoriaTests
{
    private static Chamado Criar() => Chamado.Criar("SA-AUD", 1, 1,
        SlaCategoria.Criar("Portal", "Login", Prioridade.Alta, 60, 480), "Portal", "Login", "Auditoria");

    [Fact]
    public void Transicao_RegistraAgregadoExecutorEstadosEInstanteExato()
    {
        var chamado = Criar();
        var agora = DateTime.UtcNow;
        chamado.MudarStatus(StatusChamado.EmAndamento, agora, 2);

        var log = Assert.Single(chamado.LogsAuditoria);
        Assert.Same(chamado, log.Chamado);
        Assert.Equal("StatusAlterado", log.Acao);
        Assert.Equal("status", log.CampoAlterado);
        Assert.Equal("Aberto", log.ValorAnterior);
        Assert.Equal("EmAndamento", log.ValorNovo);
        Assert.Equal(2, log.UsuarioId);
        Assert.Equal(agora, log.Data);
        Assert.Equal(DateTimeKind.Utc, log.Data.Kind);
        Assert.Equal(agora, chamado.AtualizadoEm);
    }

    [Fact]
    public void DoisCiclos_PreservamResolucaoFechamentoEReaberturaSemAlterarSla()
    {
        var chamado = Criar();
        var criado = chamado.CriadoEm;
        var resposta = chamado.SlaPrazoResposta;
        var resolucao = chamado.SlaPrazo;
        var inicio = DateTime.UtcNow;
        for (var ciclo = 0; ciclo < 2; ciclo++)
        {
            chamado.MudarStatus(StatusChamado.Resolvido, inicio.AddMinutes(ciclo * 3), 2);
            chamado.MudarStatus(StatusChamado.Fechado, inicio.AddMinutes(ciclo * 3 + 1), 2);
            chamado.MudarStatus(StatusChamado.Aberto, inicio.AddMinutes(ciclo * 3 + 2), 1);
        }
        Assert.Equal(new[] { "Resolvido", "Fechado", "Aberto", "Resolvido", "Fechado", "Aberto" }, chamado.LogsAuditoria.Select(l => l.ValorNovo));
        Assert.Equal(6, chamado.LogsAuditoria.Select(l => l.Data).Distinct().Count());
        Assert.Null(chamado.FechadoEm);
        Assert.Equal(criado, chamado.CriadoEm);
        Assert.Equal(resposta, chamado.SlaPrazoResposta);
        Assert.Equal(resolucao, chamado.SlaPrazo);
    }

    [Fact]
    public void StatusIgual_NaoGeraEventoNemAlteraInstante()
    {
        var chamado = Criar();
        var atualizado = chamado.AtualizadoEm;
        chamado.MudarStatus(StatusChamado.Aberto, DateTime.UtcNow, 2);
        Assert.Empty(chamado.LogsAuditoria);
        Assert.Equal(atualizado, chamado.AtualizadoEm);
    }

    [Fact]
    public void TransicaoInvalida_NaoAlteraEstadoNemHistorico()
    {
        var chamado = Criar();
        chamado.MudarStatus(StatusChamado.Resolvido, DateTime.UtcNow, 2);
        var atualizado = chamado.AtualizadoEm;
        Assert.Throws<DomainException>(() => chamado.MudarStatus(StatusChamado.AguardandoCliente, DateTime.UtcNow, 2));
        Assert.Single(chamado.LogsAuditoria);
        Assert.Equal(StatusChamado.Resolvido, chamado.Status);
        Assert.Equal(atualizado, chamado.AtualizadoEm);
    }

    [Theory]
    [InlineData(DateTimeKind.Local)]
    [InlineData(DateTimeKind.Unspecified)]
    public void InstanteSemUtc_RejeitaAntesDeModificarAgregado(DateTimeKind kind)
    {
        var chamado = Criar();
        Assert.Throws<DomainException>(() => chamado.MudarStatus(StatusChamado.Resolvido, DateTime.SpecifyKind(DateTime.UtcNow, kind), 2));
        Assert.Empty(chamado.LogsAuditoria);
        Assert.Equal(StatusChamado.Aberto, chamado.Status);
    }

    [Fact]
    public void FechamentoDiretoSemExecutor_NaoInventaResolucao()
    {
        var chamado = Criar();
        chamado.MudarStatus(StatusChamado.Fechado, DateTime.UtcNow);
        var log = Assert.Single(chamado.LogsAuditoria);
        Assert.Null(log.UsuarioId);
        Assert.Equal("Aberto", log.ValorAnterior);
        Assert.Equal("Fechado", log.ValorNovo);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(-1)]
    public void ExecutorInvalido_RejeitaAntesDeModificarAgregado(int executor)
    {
        var chamado = Criar();
        Assert.Throws<DomainException>(() => chamado.MudarStatus(StatusChamado.Resolvido, DateTime.UtcNow, executor));
        Assert.Empty(chamado.LogsAuditoria);
        Assert.Equal(StatusChamado.Aberto, chamado.Status);
    }
}
