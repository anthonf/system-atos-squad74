using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SupportAtos.Api.Authentication;
using SupportAtos.Application.DTOs;
using SupportAtos.Application.Services;
using SupportAtos.Domain.Enums;

namespace SupportAtos.Api.Controllers;

[ApiController]
[Route("api/automacao/sla")]
[Authorize(Policy = AuthenticationSetup.PolicyAutomacao)]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
[RequestSizeLimit(65536)]
[ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status401Unauthorized)]
[ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
[ProducesResponseType(typeof(ValidationProblemDetails), StatusCodes.Status400BadRequest)]
public sealed class AutomacaoSlaController(MonitoramentoSlaService monitoramento, ControleEntregasSlaService entregas) : ControllerBase
{
    /// <summary>Avalia um lote; repetir nao duplica alertas. Reiniciar depoisId em zero a cada varredura.</summary>
    [HttpPost("avaliacoes")]
    [ProducesResponseType(typeof(ResultadoMonitoramentoSla), StatusCodes.Status200OK)]
    public async Task<ActionResult<ResultadoMonitoramentoSla>> Avaliar(AvaliarSlaRequest input, CancellationToken cancellationToken)
        => Ok(await monitoramento.AvaliarLoteAsync(input.DepoisId, input.Tamanho, cancellationToken));

    /// <summary>Reserva e revalida ate 100 entregas. Obsoletas sao canceladas; nao realiza envio.</summary>
    [HttpPost("entregas/reservas")]
    [ProducesResponseType(typeof(ReservaNotificacoesSlaDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<ReservaNotificacoesSlaDto>> Reservar(ReservarSlaRequest input, CancellationToken cancellationToken)
        => Ok(await entregas.ReservarNotificacoesAsync(input.Canal!.Value, input.Limite, cancellationToken));

    /// <summary>Resultados independentes por entrega. Token invalido nao interrompe os demais itens.</summary>
    [HttpPost("entregas/resultados")]
    [ProducesResponseType(typeof(IReadOnlyList<ResultadoRegistroEntregaSlaDto>), StatusCodes.Status200OK)]
    public async Task<ActionResult<IReadOnlyList<ResultadoRegistroEntregaSlaDto>>> Resultados(ResultadosSlaRequest input, CancellationToken cancellationToken)
        => Ok(await entregas.RegistrarResultadosAsync(input.Resultados!.Select(i => i is null ? null
            : new RegistroResultadoEntregaSla(i.EntregaId, i.TokenReserva, i.Resultado)).ToArray(), cancellationToken));
}

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed class AvaliarSlaRequest
{
    [Range(0, int.MaxValue)] public int DepoisId { get; init; }
    [Range(1, 1000)] public int Tamanho { get; init; } = 200;
}

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed class ReservarSlaRequest
{
    [Required, EnumDataType(typeof(CanalAlertaSla))] public CanalAlertaSla? Canal { get; init; }
    [Range(1, 100)] public int Limite { get; init; } = 100;
}

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed class ResultadosSlaRequest
{
    [Required, MinLength(1), MaxLength(100)] public ResultadoSlaRequest?[]? Resultados { get; init; }
}

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed class ResultadoSlaRequest
{
    public Guid EntregaId { get; init; }
    public Guid TokenReserva { get; init; }
    public ResultadoEntregaSla? Resultado { get; init; }
}
