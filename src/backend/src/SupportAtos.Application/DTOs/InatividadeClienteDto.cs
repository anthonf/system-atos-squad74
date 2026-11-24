using SupportAtos.Domain.Entities;

namespace SupportAtos.Application.DTOs;

public record ContextoInatividadeCliente(Chamado Chamado, DateTime? UltimaEntradaAuditada, bool ClienteRespondeu);
public record LoteInatividadeCliente(int Avaliados, int ProximoId, IReadOnlyList<WebhookEvent> Fechados);
public record ResultadoInatividadeCliente(bool Habilitada, int Avaliados, int ProximoId, int Fechados);
