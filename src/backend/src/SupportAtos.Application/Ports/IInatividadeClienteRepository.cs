using SupportAtos.Application.DTOs;

namespace SupportAtos.Application.Ports;

public interface IInatividadeClienteRepository
{
    Task<LoteInatividadeCliente> ExecutarLoteAsync(int depoisId, int tamanho, DateTime limite,
        Func<ContextoInatividadeCliente, bool> aplicar, CancellationToken cancellationToken);
}
