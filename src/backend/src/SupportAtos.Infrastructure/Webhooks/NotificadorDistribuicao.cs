using System.Net.Http.Json;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using SupportAtos.Application.DTOs;
using SupportAtos.Application.Ports;

namespace SupportAtos.Infrastructure.Webhooks;

public sealed class DistribuicaoWebhookSettings
{
    public string? Url { get; set; }
    public string? ApiKey { get; set; }
}

public sealed class NotificadorDistribuicao(IHttpClientFactory clients, IOptions<DistribuicaoWebhookSettings> options,
    ILogger<NotificadorDistribuicao> logger) : INotificadorDistribuicao
{
    public async Task EnviarAsync(WebhookEvent evento, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(options.Value.Url)) return;
        try
        {
            using var client = clients.CreateClient("distribuicao");
            client.Timeout = TimeSpan.FromSeconds(3);
            using var request = new HttpRequestMessage(HttpMethod.Post, options.Value.Url)
            {
                Content = JsonContent.Create(new { evento.Evento, evento.CodigoPublico })
            };
            request.Headers.TryAddWithoutValidation("X-Api-Key", options.Value.ApiKey);
            using var response = await client.SendAsync(request, ct);
            if (!response.IsSuccessStatusCode)
                logger.LogWarning("RF03: n8n respondeu {Status}; recuperação periódica retomará a fila.", (int)response.StatusCode);
        }
        catch (Exception e) when (e is HttpRequestException or OperationCanceledException)
        {
            // O chamado já está persistido. Não impedir a resposta nem o webhook do Portal.
            logger.LogWarning("RF03: comunicação com n8n indisponível; recuperação periódica retomará a fila.");
        }
    }
}
