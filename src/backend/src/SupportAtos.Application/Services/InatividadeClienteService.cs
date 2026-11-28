using Microsoft.Extensions.Options;
using SupportAtos.Application.DTOs;
using SupportAtos.Application.Options;
using SupportAtos.Application.Ports;
using SupportAtos.Domain.Entities;
using SupportAtos.Domain.Enums;

namespace SupportAtos.Application.Services;

public sealed class InatividadeClienteService(IInatividadeClienteRepository repository,
    IOptions<InatividadeClienteOptions> options, TimeProvider relogio, IWebhookDispatcher webhook)
{
    public const string Executor = "automacao:inatividade-cliente";

    public async Task<ResultadoInatividadeCliente> ExecutarAsync(int depoisId = 0, int tamanho = 200,
        CancellationToken cancellationToken = default)
    {
        if (depoisId < 0 || tamanho is < 1 or > 1000) throw new ArgumentOutOfRangeException(nameof(tamanho));
        var politica = options.Value;
        if (!politica.Valida()) throw new InvalidOperationException("Politica de inatividade invalida; escalonamento nao implementado.");
        if (!politica.Habilitada) return new(false, 0, depoisId, 0);
        var agora = relogio.GetUtcNow().UtcDateTime;
        var limite = agora.AddMinutes(-politica.PrazoMinutos);
        var lote = await repository.ExecutarLoteAsync(depoisId, tamanho, limite, contexto =>
        {
            var chamado = contexto.Chamado;
            if (chamado.Status != StatusChamado.AguardandoCliente
                || chamado.AguardandoDesde is not DateTime entrada || entrada > limite
                || contexto.UltimaEntradaAuditada != entrada || contexto.ClienteRespondeu) return false;

            chamado.MudarStatus(StatusChamado.Fechado, agora); // Mesmo dominio e StatusAlterado da #44.
            chamado.LogsAuditoria.Add(LogAuditoria.Registrar(chamado.Id, null, "AutomacaoInatividadeCliente",
                "executor", entrada.ToString("O"), Executor, agora));
            return true;
        }, cancellationToken);
        // Somente apos commit; mesmo dispatcher usado pelas transicoes manuais.
        foreach (var evento in lote.Fechados) await webhook.EnviarAsync(evento, cancellationToken);
        return new(true, lote.Avaliados, lote.ProximoId, lote.Fechados.Count);
    }
}
