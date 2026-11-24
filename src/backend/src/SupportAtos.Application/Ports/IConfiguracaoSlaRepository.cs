using SupportAtos.Application.DTOs;
namespace SupportAtos.Application.Ports;

public interface IConfiguracaoSlaRepository
{
    Task<IReadOnlyList<ConfiguracaoSlaDto>> ListarAsync(CancellationToken ct);
    Task<ConfiguracaoSlaDto> SalvarAsync(int? id, SalvarConfiguracaoSlaInput input, int usuarioId, CancellationToken ct);
}
