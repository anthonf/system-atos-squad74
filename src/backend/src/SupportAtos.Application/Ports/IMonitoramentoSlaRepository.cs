using SupportAtos.Application.DTOs;

namespace SupportAtos.Application.Ports;

public interface IMonitoramentoSlaRepository
{
    Task<LoteMonitoramentoSla> ObterLoteAsync(int depoisId, int tamanho, CancellationToken cancellationToken);
    Task<int> RegistrarAsync(IReadOnlyList<RegistroAlertaSla> registros, CancellationToken cancellationToken);
}
