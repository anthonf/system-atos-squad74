using SupportAtos.Application.DTOs;
using SupportAtos.Application.Ports;
using SupportAtos.Domain.Entities;
using SupportAtos.Domain.Enums;

namespace SupportAtos.Application.Services;

/// <summary>Politica RF09 sobre a apuracao oficial. Nao envia, nao altera chamados e nao agenda execucoes.</summary>
public sealed class MonitoramentoSlaService(IMonitoramentoSlaRepository repository, TimeProvider relogio)
{
    public async Task<ResultadoMonitoramentoSla> AvaliarLoteAsync(int depoisId = 0, int tamanho = 200,
        CancellationToken cancellationToken = default)
    {
        if (depoisId < 0 || tamanho is < 1 or > 1000) throw new ArgumentOutOfRangeException(nameof(tamanho));
        // O instante e capturado depois da leitura para nao tratar evidencias recentes como eventos futuros.
        var lote = await repository.ObterLoteAsync(depoisId, tamanho, cancellationToken);
        var agora = relogio.GetUtcNow().UtcDateTime;
        var registros = new List<RegistroAlertaSla>();
        foreach (var chamado in lote.Chamados)
        {
            if (chamado.Status is StatusChamado.Resolvido or StatusChamado.Fechado) continue;
            var apuracao = CalculadorSla.Calcular(chamado, lote.Evidencias[chamado.Id], agora);
            var destinatarios = lote.Supervisores.Concat(chamado.AgenteId is int id ? new[] { id } : []).Distinct().ToArray();
            Adicionar(DimensaoSla.Resposta, apuracao.Resposta);
            Adicionar(DimensaoSla.Resolucao, apuracao.Resolucao);

            void Adicionar(DimensaoSla dimensao, ResultadoPrazoSlaDto resultado)
            {
                var nivel = PoliticaAlertaSla.ObterNivel(chamado, resultado);
                if (nivel.HasValue)
                    registros.Add(new(AlertaSla.Criar(chamado.Id, dimensao, nivel.Value, resultado.Prazo!.Value, agora, destinatarios),
                        chamado.AtualizadoEm, chamado.AgenteId));
            }
        }
        var criados = await repository.RegistrarAsync(registros, cancellationToken);
        return new(lote.Chamados.Count, lote.Chamados.LastOrDefault()?.Id ?? depoisId, criados);
    }
}
