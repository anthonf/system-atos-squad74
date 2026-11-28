using SupportAtos.Domain.Entities;

namespace SupportAtos.Application.Ports;

public interface IDistribuicaoRepository
{
    // Serializa seleção, atribuição e auditoria; inclui atribuições manuais.
    Task<Chamado?> ExecutarAsync(string codigo, Func<Chamado, Task> aplicar, CancellationToken ct);
    Task<IReadOnlyList<int>> ExcluidosAsync(int chamadoId, CancellationToken ct);
    Task<IReadOnlyList<string>> PendentesAsync(int depoisId, int tamanho, CancellationToken ct);
    Task<IReadOnlyList<int>> EspecialidadesAsync(int usuarioId, CancellationToken ct);
    Task ConfigurarEspecialidadesAsync(int usuarioId, IReadOnlyCollection<int> categorias, CancellationToken ct);
}
