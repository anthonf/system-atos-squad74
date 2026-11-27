using SupportAtos.Domain.Enums;

namespace SupportAtos.Application.DTOs;

public record NotificacaoSlaDto(Guid Id, string CodigoPublico, DimensaoSla Dimensao,
    NivelAlertaSla Nivel, DateTime Prazo, DateTime CriadoEm, DateTime? LidaEm, bool Cancelada);
public record PaginaNotificacoesSlaDto(IReadOnlyList<NotificacaoSlaDto> Itens,
    int Pagina, int Tamanho, int Total, int NaoLidas);
public record ContagemNotificacoesSlaDto(int NaoLidas);
