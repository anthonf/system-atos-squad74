namespace SupportAtos.Application.DTOs;

public enum EstadoSla { Pendente, Cumprido, Violado, Indeterminado }

public record ResultadoPrazoSlaDto(
    DateTime? Prazo, DateTime? MomentoEfetivo, EstadoSla Estado,
    double? AtrasoSegundos, double? AntecedenciaSegundos, string? Motivo = null);

public record CicloSlaDto(int Numero, DateTime InicioEm, DateTime? ResolvidoEm = null,
    DateTime? FechadoEm = null, DateTime? ReabertoEm = null);

public record ApuracaoSlaDto(DateTime AvaliadoEm, ResultadoPrazoSlaDto Resposta,
    ResultadoPrazoSlaDto Resolucao, bool HistoricoCompleto, IReadOnlyList<CicloSlaDto> Ciclos);
