using SupportAtos.Domain.Entities;
namespace SupportAtos.Application.Ports;
public interface IDesatribuicaoRepository
{
    Task<IReadOnlyList<SolicitacaoDesatribuicao>> ListarAsync(int? solicitante, string? codigo, CancellationToken ct);
    Task<SolicitacaoDesatribuicao?> ObterAsync(Guid id, CancellationToken ct);
    Task<bool> PendenteAsync(int chamado, CancellationToken ct);
    void Adicionar(SolicitacaoDesatribuicao solicitacao);
    Task NotificarGestoresAsync(string codigo, string evento, string chave, CancellationToken ct);
    void Notificar(int usuario, string codigo, string evento, string chave);
    Task<IReadOnlyList<NotificacaoDesatribuicao>> NotificacoesAsync(int usuario, CancellationToken ct);
    Task LerAsync(Guid id, int usuario, CancellationToken ct);
}
