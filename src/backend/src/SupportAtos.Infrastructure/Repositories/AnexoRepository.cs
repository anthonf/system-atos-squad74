using Microsoft.EntityFrameworkCore;
using SupportAtos.Application.Ports;
using SupportAtos.Domain.Entities;
using SupportAtos.Infrastructure.Persistence;

namespace SupportAtos.Infrastructure.Repositories;

public class AnexoRepository : IAnexoRepository
{
    private readonly SupportAtosDbContext _context;

    public AnexoRepository(SupportAtosDbContext context)
    {
        _context = context;
    }

    public Task AddEmLoteAsync(IEnumerable<Anexo> anexos, CancellationToken cancellationToken = default)
    {
        _context.Anexos.AddRange(anexos);
        return Task.CompletedTask;
    }

    public Task<Anexo?> ObterAsync(int id, int chamadoId, CancellationToken cancellationToken = default)
        => _context.Anexos
            .Include(a => a.Interacao)
            .FirstOrDefaultAsync(a => a.Id == id && a.ChamadoId == chamadoId, cancellationToken);

    public Task<int> ContarPorChamadoAsync(int chamadoId, CancellationToken cancellationToken = default)
        => _context.Anexos.CountAsync(a => a.ChamadoId == chamadoId, cancellationToken);

    public async Task<long> SomarBytesPorChamadoAsync(int chamadoId, CancellationToken cancellationToken = default)
        => await _context.Anexos
            .Where(a => a.ChamadoId == chamadoId)
            .SumAsync(a => (long)a.TamanhoBytes, cancellationToken);
}
