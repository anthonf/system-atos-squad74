using SupportAtos.Domain.Entities;

namespace SupportAtos.Application.Ports;

public interface ILogAuditoriaRepository
{
    Task AddAsync(LogAuditoria log, CancellationToken cancellationToken = default);
}
