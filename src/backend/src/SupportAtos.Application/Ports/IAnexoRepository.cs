using SupportAtos.Domain.Entities;

namespace SupportAtos.Application.Ports;

public interface IAnexoRepository
{
    Task AddEmLoteAsync(IEnumerable<Anexo> anexos, CancellationToken cancellationToken = default);

    Task<Anexo?> ObterAsync(int id, int chamadoId, CancellationToken cancellationToken = default);

    Task<int> ContarPorChamadoAsync(int chamadoId, CancellationToken cancellationToken = default);

    Task<long> SomarBytesPorChamadoAsync(int chamadoId, CancellationToken cancellationToken = default);
}
