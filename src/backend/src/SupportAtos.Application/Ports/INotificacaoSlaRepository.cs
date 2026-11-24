using SupportAtos.Application.DTOs;

namespace SupportAtos.Application.Ports;

public interface INotificacaoSlaRepository
{
    Task<PaginaNotificacoesSlaDto> ListarAsync(int destinatarioId, int pagina, int tamanho, CancellationToken cancellationToken);
    Task<int> ContarNaoLidasAsync(int destinatarioId, CancellationToken cancellationToken);
    Task<bool> MarcarLidaAsync(int destinatarioId, Guid id, DateTime agora, CancellationToken cancellationToken);
    Task MarcarTodasLidasAsync(int destinatarioId, DateTime agora, CancellationToken cancellationToken);
}
