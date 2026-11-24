using SupportAtos.Domain.Entities;
using SupportAtos.Application.DTOs;
using SupportAtos.Domain.Enums;

namespace SupportAtos.Application.Ports;

public interface IEntregaAlertaSlaRepository
{
    // Executa a politica da Application sobre um snapshot em lote antes do commit da reserva.
    Task<LoteReservaSla> ReservarAsync(CanalAlertaSla canal, int limite, int maxTentativas,
        DateTime agora, DateTime reservadaAte, Func<ContextoEntregaSla, bool> elegivel, CancellationToken cancellationToken);
    Task<bool> ConcluirAsync(Guid entregaId, Guid token, DateTime agora, DateTime? proximaTentativaEm,
        CancellationToken cancellationToken);
}
