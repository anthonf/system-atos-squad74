using SupportAtos.Application.Ports;
using SupportAtos.Domain.Entities;
using SupportAtos.Infrastructure.Persistence;

namespace SupportAtos.Infrastructure.Repositories;

public class LogAuditoriaRepository : ILogAuditoriaRepository
{
    private readonly SupportAtosDbContext _context;

    public LogAuditoriaRepository(SupportAtosDbContext context)
    {
        _context = context;
    }

    public Task AddAsync(LogAuditoria log, CancellationToken cancellationToken = default)
    {
        _context.LogsAuditoria.Add(log);
        return Task.CompletedTask;
    }
}
