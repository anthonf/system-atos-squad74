using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SupportAtos.Api.Authentication;
using SupportAtos.Application.DTOs;
using SupportAtos.Application.Services;

namespace SupportAtos.Api.Controllers;

[ApiController]
[Route("api/automacao/inatividade-cliente")]
[Authorize(Policy = AuthenticationSetup.PolicyAutomacao)]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
[RequestSizeLimit(4096)]
public sealed class AutomacaoInatividadeClienteController(InatividadeClienteService service) : ControllerBase
{
    /// <summary>Executa um lote. Reiniciar depoisId=0 em cada varredura; n8n nao define a politica.</summary>
    [HttpPost("execucoes")]
    [ProducesResponseType(typeof(ResultadoInatividadeCliente), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    public async Task<ActionResult<ResultadoInatividadeCliente>> Executar(ExecutarInatividadeClienteRequest input, CancellationToken cancellationToken)
        => Ok(await service.ExecutarAsync(input.DepoisId, input.Tamanho, cancellationToken));
}

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed class ExecutarInatividadeClienteRequest
{
    [Range(0, int.MaxValue)] public int DepoisId { get; init; }
    [Range(1, 1000)] public int Tamanho { get; init; } = 200;
}
