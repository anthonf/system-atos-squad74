using SupportAtos.Application.DTOs;

namespace SupportAtos.Application.Ports;

public interface INotificadorDistribuicao
{
    Task EnviarAsync(WebhookEvent evento, CancellationToken ct);
}
