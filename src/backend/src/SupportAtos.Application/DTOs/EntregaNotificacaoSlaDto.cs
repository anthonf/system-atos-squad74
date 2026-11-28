using SupportAtos.Domain.Entities;
using SupportAtos.Domain.Enums;

namespace SupportAtos.Application.DTOs;

public record ContextoEntregaSla(EntregaAlertaSla Entrega, AlertaSla Alerta, Chamado Chamado,
    EvidenciasSla Evidencias, Usuario Destinatario);
public record LoteReservaSla(IReadOnlyList<ContextoEntregaSla> Entregas, int Processadas, int Canceladas);

public record DestinatarioNotificacaoSlaDto(int Id, string? Email);
public record EntregaNotificacaoSlaDto(Guid EntregaId, Guid TokenReserva, DateTime ReservadaAte,
    DestinatarioNotificacaoSlaDto Destinatario, CanalAlertaSla Canal, string CodigoPublico,
    DimensaoSla Dimensao, NivelAlertaSla Nivel, DateTime Prazo, string Assunto, string Mensagem);
public record ReservaNotificacoesSlaDto(IReadOnlyList<EntregaNotificacaoSlaDto> Entregas, int Processadas, int Canceladas);

public enum ResultadoEntregaSla { Sucesso, Falha }
public record RegistroResultadoEntregaSla(Guid EntregaId, Guid TokenReserva, ResultadoEntregaSla? Resultado);
public record ResultadoRegistroEntregaSlaDto(Guid? EntregaId, bool Aceito, string? Erro = null);
