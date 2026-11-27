using SupportAtos.Application.Ports;
using SupportAtos.Application.DTOs;
using SupportAtos.Domain.Entities;
using SupportAtos.Domain.Enums;

namespace SupportAtos.Application.Services;

/// <summary>Primitivas de reserva/resultado para consumidores futuros. Nenhuma chamada de envio.</summary>
public sealed class ControleEntregasSlaService(IEntregaAlertaSlaRepository repository, TimeProvider relogio)
{
    public async Task<IReadOnlyList<EntregaAlertaSla>> ReservarAsync(CanalAlertaSla canal, int limite = 100,
        TimeSpan? duracao = null, int maxTentativas = 5, CancellationToken cancellationToken = default)
        => (await ReservarLoteAsync(canal, limite, duracao, maxTentativas, cancellationToken))
            .Entregas.Select(c => c.Entrega).ToArray();

    private Task<LoteReservaSla> ReservarLoteAsync(CanalAlertaSla canal, int limite,
        TimeSpan? duracao, int maxTentativas, CancellationToken cancellationToken)
    {
        var validade = duracao ?? TimeSpan.FromMinutes(5);
        if (!Enum.IsDefined(canal) || limite is < 1 or > 1000 || maxTentativas is < 1 or > 100
            || validade <= TimeSpan.Zero || validade > TimeSpan.FromHours(1))
            throw new ArgumentOutOfRangeException(nameof(limite));
        var agora = relogio.GetUtcNow().UtcDateTime;
        return repository.ReservarAsync(canal, limite, maxTentativas, agora, agora.Add(validade),
            c => Elegivel(c, relogio.GetUtcNow().UtcDateTime), cancellationToken);
    }

    private static bool Elegivel(ContextoEntregaSla contexto, DateTime agora)
    {
        var (entrega, alerta, chamado, evidencias, destinatario) = contexto;
        var responsavel = destinatario.Papel == PapelUsuario.Supervisor
            || (destinatario.Id == chamado.AgenteId && destinatario.Papel is PapelUsuario.Agente or PapelUsuario.Admin);
        if (!responsavel) return false;
        var apuracao = CalculadorSla.Calcular(chamado, evidencias, agora);
        var resultado = alerta.Dimensao == DimensaoSla.Resposta ? apuracao.Resposta : apuracao.Resolucao;
        return resultado.Prazo == alerta.Prazo && PoliticaAlertaSla.ObterNivel(chamado, resultado) == alerta.Nivel;
    }

    public async Task<ReservaNotificacoesSlaDto> ReservarNotificacoesAsync(CanalAlertaSla canal, int limite = 100,
        CancellationToken cancellationToken = default)
    {
        var lote = await ReservarLoteAsync(canal, limite, null, 5, cancellationToken);
        var entregas = lote.Entregas.Select(c =>
        {
            var assunto = $"SLA {c.Alerta.Dimensao}: {c.Alerta.Nivel} — {c.Chamado.CodigoPublico}";
            var mensagem = $"Chamado {c.Chamado.CodigoPublico}. SLA de {c.Alerta.Dimensao}: {c.Alerta.Nivel}. Prazo: {c.Alerta.Prazo:O} (UTC).";
            return new EntregaNotificacaoSlaDto(c.Entrega.Id, c.Entrega.TokenReserva!.Value, c.Entrega.ReservadaAte!.Value,
                new(c.Destinatario.Id, canal == CanalAlertaSla.Email ? c.Destinatario.Email : null), canal,
                c.Chamado.CodigoPublico, c.Alerta.Dimensao, c.Alerta.Nivel, c.Alerta.Prazo, assunto, mensagem);
        }).ToArray();
        return new(entregas, lote.Processadas, lote.Canceladas);
    }

    public async Task<IReadOnlyList<ResultadoRegistroEntregaSlaDto>> RegistrarResultadosAsync(
        IReadOnlyList<RegistroResultadoEntregaSla?> resultados, CancellationToken cancellationToken = default)
    {
        if (resultados.Count is < 1 or > 100) throw new ArgumentOutOfRangeException(nameof(resultados));
        var retorno = new List<ResultadoRegistroEntregaSlaDto>();
        foreach (var item in resultados)
        {
            if (item is null || item.EntregaId == Guid.Empty || item.TokenReserva == Guid.Empty
                || !item.Resultado.HasValue || !Enum.IsDefined(item.Resultado.Value))
            {
                retorno.Add(new(item?.EntregaId, false, "ResultadoInvalido"));
                continue;
            }
            var aceito = item.Resultado == ResultadoEntregaSla.Sucesso
                ? await ConfirmarAsync(item.EntregaId, item.TokenReserva, cancellationToken)
                : await RegistrarFalhaAsync(item.EntregaId, item.TokenReserva, TimeSpan.FromMinutes(1), cancellationToken);
            retorno.Add(new(item.EntregaId, aceito, aceito ? null : "ReservaInvalida"));
        }
        return retorno;
    }

    public Task<bool> ConfirmarAsync(Guid entregaId, Guid token, CancellationToken cancellationToken = default)
        => repository.ConcluirAsync(entregaId, token, relogio.GetUtcNow().UtcDateTime, null, cancellationToken);

    public Task<bool> RegistrarFalhaAsync(Guid entregaId, Guid token, TimeSpan espera,
        CancellationToken cancellationToken = default)
    {
        if (espera <= TimeSpan.Zero || espera > TimeSpan.FromDays(1)) throw new ArgumentOutOfRangeException(nameof(espera));
        var agora = relogio.GetUtcNow().UtcDateTime;
        return repository.ConcluirAsync(entregaId, token, agora, agora.Add(espera), cancellationToken);
    }
}
