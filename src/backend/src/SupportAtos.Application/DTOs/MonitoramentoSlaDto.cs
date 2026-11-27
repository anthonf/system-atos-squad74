using SupportAtos.Domain.Entities;

namespace SupportAtos.Application.DTOs;

public record LoteMonitoramentoSla(IReadOnlyList<Chamado> Chamados,
    IReadOnlyDictionary<int, EvidenciasSla> Evidencias, IReadOnlyList<int> Supervisores);

public record RegistroAlertaSla(AlertaSla Alerta, DateTime? AtualizadoEm, int? AgenteId);

// ProximoId e cursor exclusivo. Reiniciar em zero em cada varredura completa.
public record ResultadoMonitoramentoSla(int Avaliados, int ProximoId, int AlertasCriados);
