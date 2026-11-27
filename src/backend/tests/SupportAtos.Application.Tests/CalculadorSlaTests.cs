using SupportAtos.Application.DTOs;
using SupportAtos.Application.Services;
using SupportAtos.Application.Tests.Fakes;
using SupportAtos.Domain.Entities;
using SupportAtos.Domain.Enums;

namespace SupportAtos.Application.Tests;

public class CalculadorSlaTests
{
    private static Chamado Novo() => Chamado.Criar("SA-SLA", 1, 1,
        SlaCategoria.Criar("Portal", "Acesso", Prioridade.Media, 60, 480), "Portal", "Acesso", "SLA");

    [Theory]
    [InlineData(-1, EstadoSla.Cumprido)]
    [InlineData(0, EstadoSla.Cumprido)]
    [InlineData(1, EstadoSla.Violado)]
    public void Resposta_ComparaInstanteSemArredondar(int segundos, EstadoSla estado)
    {
        var c = Novo();
        var evento = c.SlaPrazoResposta!.Value.AddSeconds(segundos);
        c.AdicionarInteracao(2, TipoInteracao.Publica, "Resposta", evento, true);
        var resultado = CalculadorSla.Calcular(c, c.SlaPrazo.AddDays(1)).Resposta;
        Assert.Equal(estado, resultado.Estado);
        Assert.Equal(evento, resultado.MomentoEfetivo);
        Assert.Equal(Math.Max(0, segundos), resultado.AtrasoSegundos);
        Assert.Equal(Math.Max(0, -segundos), resultado.AntecedenciaSegundos);
    }

    [Fact]
    public void IgnoraAberturaInternaClienteENota_ECongelaPrimeiraResposta()
    {
        var c = Novo();
        c.AdicionarInteracao(2, TipoInteracao.Publica, "Abertura interna", c.CriadoEm, false);
        c.AdicionarInteracao(1, TipoInteracao.Publica, "Cliente", c.CriadoEm.AddMinutes(1), false);
        c.AdicionarInteracao(2, TipoInteracao.NotaInterna, "Nota", c.CriadoEm.AddMinutes(2), false);
        var primeira = c.SlaPrazoResposta!.Value.AddSeconds(-10);
        c.AdicionarInteracao(3, TipoInteracao.Publica, "Atendimento", primeira, true);
        c.AdicionarInteracao(2, TipoInteracao.Publica, "Posterior", c.SlaPrazoResposta.Value.AddMinutes(10), true);
        var resultado = CalculadorSla.Calcular(c, c.SlaPrazo.AddDays(1));
        Assert.Equal(primeira, resultado.Resposta.MomentoEfetivo);
        Assert.Equal(EstadoSla.Cumprido, resultado.Resposta.Estado);
    }

    [Theory]
    [InlineData(-1, EstadoSla.Cumprido)]
    [InlineData(0, EstadoSla.Cumprido)]
    [InlineData(1, EstadoSla.Violado)]
    public void Resolucao_UsaEventoDaAuditoria(int segundos, EstadoSla estado)
    {
        var c = Novo();
        var evento = c.SlaPrazo.AddSeconds(segundos);
        c.MudarStatus(StatusChamado.Resolvido, evento, 2);
        var resultado = CalculadorSla.Calcular(c, c.SlaPrazo.AddDays(1)).Resolucao;
        Assert.Equal(estado, resultado.Estado);
        Assert.Equal(evento, resultado.MomentoEfetivo);
        Assert.Equal(Math.Max(0, segundos), resultado.AtrasoSegundos);
    }

    [Fact]
    public void Reaberturas_PreservamCiclosEPrazos_ResultadoUsaPrimeiraResolucao()
    {
        var c = Novo();
        var original = c.SlaPrazo;
        var resposta = c.SlaPrazoResposta;
        var primeira = original.AddMinutes(-5);
        c.MudarStatus(StatusChamado.Resolvido, primeira, 2);
        c.MudarStatus(StatusChamado.Fechado, original, 2);
        c.MudarStatus(StatusChamado.Aberto, original.AddMinutes(1), 2);
        c.MudarStatus(StatusChamado.Resolvido, original.AddMinutes(10), 2);
        c.MudarStatus(StatusChamado.EmAndamento, original.AddMinutes(11), 2);
        var resultado = CalculadorSla.Calcular(c, original.AddDays(1));
        Assert.Equal(EstadoSla.Cumprido, resultado.Resolucao.Estado);
        Assert.Equal(primeira, resultado.Resolucao.MomentoEfetivo);
        Assert.Equal(3, resultado.Ciclos.Count);
        Assert.Equal(original, resultado.Ciclos[0].FechadoEm);
        Assert.Equal(original.AddMinutes(10), resultado.Ciclos[1].ResolvidoEm);
        Assert.Null(resultado.Ciclos[2].ResolvidoEm);
        Assert.Equal(original, c.SlaPrazo);
        Assert.Equal(resposta, c.SlaPrazoResposta);
    }

    [Theory]
    [InlineData(-1, EstadoSla.Pendente)]
    [InlineData(0, EstadoSla.Pendente)]
    [InlineData(1, EstadoSla.Violado)]
    public void SemEvento_AvaliaContraRelogioRecebido(int segundos, EstadoSla esperado)
    {
        var c = Novo();
        var resultado = CalculadorSla.Calcular(c, c.SlaPrazoResposta!.Value.AddSeconds(segundos));
        Assert.Equal(esperado, resultado.Resposta.Estado);
        Assert.Null(resultado.Resposta.MomentoEfetivo);
    }

    [Fact]
    public void EsperaPeloCliente_NaoSuspendePrazo()
    {
        var c = Novo();
        c.MudarStatus(StatusChamado.AguardandoCliente, c.CriadoEm.AddMinutes(1), 2);
        var resultado = CalculadorSla.Calcular(c, c.SlaPrazo.AddSeconds(1));
        Assert.Equal(EstadoSla.Violado, resultado.Resposta.Estado);
        Assert.Equal(EstadoSla.Violado, resultado.Resolucao.Estado);
    }

    [Fact]
    public void FechadoSemResolucao_NaoUsaFechadoEmComoResolucao()
    {
        var c = Novo();
        c.MudarStatus(StatusChamado.Fechado, c.CriadoEm.AddMinutes(1), 2);
        var resultado = CalculadorSla.Calcular(c, c.SlaPrazo.AddDays(1));
        Assert.Equal(EstadoSla.Indeterminado, resultado.Resolucao.Estado);
        Assert.Equal("FechamentoSemResolucao", resultado.Resolucao.Motivo);
        Assert.Null(resultado.Resolucao.MomentoEfetivo);
        Assert.Null(resultado.Ciclos[0].ResolvidoEm);
    }

    [Fact]
    public void PrazoAusente_NaoInventarVencimento()
    {
        var c = Novo();
        c.SetForTest(nameof(Chamado.SlaPrazoResposta), null);
        c.SetForTest(nameof(Chamado.SlaPrazo), default(DateTime));
        var resultado = CalculadorSla.Calcular(c, DateTime.UtcNow);
        Assert.Equal(EstadoSla.Indeterminado, resultado.Resposta.Estado);
        Assert.Equal(EstadoSla.Indeterminado, resultado.Resolucao.Estado);
        Assert.Null(resultado.Resposta.AtrasoSegundos);
        Assert.Null(resultado.Resolucao.Prazo);
    }

    [Fact]
    public void LegadoNaoAtestaPrimeiroEvento_MasPreservaCiclosObservados()
    {
        var c = Novo();
        c.SetForTest(nameof(Chamado.HistoricoSlaCompleto), false);
        c.AdicionarInteracao(2, TipoInteracao.Publica, "Conhecida", c.CriadoEm.AddMinutes(1), true);
        c.MudarStatus(StatusChamado.Resolvido, c.CriadoEm.AddMinutes(2), 2);
        var resultado = CalculadorSla.Calcular(c, c.SlaPrazo);
        Assert.Equal(EstadoSla.Indeterminado, resultado.Resposta.Estado);
        Assert.Equal(EstadoSla.Indeterminado, resultado.Resolucao.Estado);
        Assert.Null(resultado.Resolucao.MomentoEfetivo);
        Assert.NotNull(resultado.Ciclos[0].ResolvidoEm);
        Assert.False(resultado.HistoricoCompleto);
    }

    [Theory]
    [InlineData(true, EstadoSla.Indeterminado)]
    [InlineData(false, EstadoSla.Cumprido)]
    public void InteracaoPublicaNaoClassificada_SoInvalidaSePuderSerAnterior(bool antes, EstadoSla esperado)
    {
        var c = Novo();
        c.AdicionarInteracao(2, TipoInteracao.Publica, "Conhecida", c.CriadoEm.AddMinutes(2), true);
        var legado = c.AdicionarInteracao(3, TipoInteracao.Publica, "Desconhecida", c.CriadoEm.AddMinutes(antes ? 1 : 3), false);
        // Simula materializacao de uma interacao antiga; a fabrica nova nao aceita null.
        legado.SetForTest(nameof(Interacao.RespostaPublicaEquipeSla), null);
        Assert.Equal(esperado, CalculadorSla.Calcular(c, c.SlaPrazo).Resposta.Estado);
    }

    [Fact]
    public void LacunaNaAuditoria_NaoAtestaPrimeiraResolucao()
    {
        var c = Novo();
        c.MudarStatus(StatusChamado.EmAndamento, c.CriadoEm.AddMinutes(1), 2);
        c.MudarStatus(StatusChamado.Resolvido, c.CriadoEm.AddMinutes(2), 2);
        c.LogsAuditoria.Remove(c.LogsAuditoria.First());
        var resultado = CalculadorSla.Calcular(c, c.SlaPrazo);
        Assert.Equal(EstadoSla.Indeterminado, resultado.Resolucao.Estado);
        Assert.False(resultado.HistoricoCompleto);
    }

    [Fact]
    public void NaoConsultaPapelAtualENaoAlteraAgregado()
    {
        var c = Novo();
        var autor = Usuario.Criar("Agente", "agente@example.invalid", 1, PapelUsuario.Agente);
        var interacao = c.AdicionarInteracao(2, TipoInteracao.Publica, "Resposta", c.CriadoEm.AddMinutes(1), true);
        interacao.SetForTest(nameof(Interacao.Usuario), autor);
        autor.AlterarPapel(PapelUsuario.Cliente);
        var atualizado = c.AtualizadoEm;
        var agora = c.SlaPrazo;
        var primeiro = CalculadorSla.Calcular(c, agora);
        var segundo = CalculadorSla.Calcular(c, agora);
        Assert.Equal(EstadoSla.Cumprido, primeiro.Resposta.Estado);
        Assert.Equal(primeiro.Resposta, segundo.Resposta);
        Assert.Equal(atualizado, c.AtualizadoEm);
        Assert.Empty(c.LogsAuditoria);
    }

    [Theory]
    [InlineData(PapelUsuario.Agente)]
    [InlineData(PapelUsuario.Supervisor)]
    [InlineData(PapelUsuario.Admin)]
    [InlineData(PapelUsuario.Cliente)]
    public async Task UseCase_ClassificaInteracaoNoEnvio(PapelUsuario papel)
    {
        var c = Novo();
        if (papel == PapelUsuario.Agente)
        {
            c.AtribuirAgente(1, DateTime.UtcNow);
        }
        var repo = new FakeChamadoRepository();
        await repo.AddAsync(c);
        var user = new FakeCurrentUser { Usuario = FakeCurrentUser.ContextoPadrao with { Papel = papel } };
        await new SupportAtos.Application.UseCases.ResponderChamadoUseCase(user, repo, new FakeUnitOfWork(), new Webhook())
            .Handle(c.CodigoPublico, new ResponderChamadoInput("Enviada"));
        Assert.Equal(papel != PapelUsuario.Cliente, Assert.Single(c.Interacoes).RespostaPublicaEquipeSla);
    }

    private sealed class Webhook : SupportAtos.Application.Ports.IWebhookDispatcher
    {
        public Task EnviarAsync(WebhookEvent evento, CancellationToken cancellationToken = default) => Task.CompletedTask;
    }
}
