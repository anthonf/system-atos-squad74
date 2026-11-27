using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SupportAtos.Api.Authentication;
using SupportAtos.Application.DTOs;
using SupportAtos.Application.Services;

namespace SupportAtos.Api.Controllers;

[ApiController]
[Route("api/notificacoes/sla")]
[Authorize(Policy = AuthenticationSetup.PolicyEquipe)]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
[ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status401Unauthorized)]
[ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
public sealed class NotificacoesSlaController(NotificacoesSlaService service) : ControllerBase
{
    [HttpGet]
    [ProducesResponseType(typeof(PaginaNotificacoesSlaDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<PaginaNotificacoesSlaDto>> Listar(
        [FromQuery, Range(1, 10000)] int pagina = 1, [FromQuery, Range(1, 100)] int tamanho = 20,
        CancellationToken cancellationToken = default)
        => Ok(await service.ListarAsync(pagina, tamanho, cancellationToken));

    [HttpGet("nao-lidas/contagem")]
    [ProducesResponseType(typeof(ContagemNotificacoesSlaDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<ContagemNotificacoesSlaDto>> Contar(CancellationToken cancellationToken)
        => Ok(await service.ContarAsync(cancellationToken));

    [HttpPut("{id:guid}/leitura")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> MarcarLida(Guid id, CancellationToken cancellationToken)
    {
        await service.MarcarLidaAsync(id, cancellationToken);
        return NoContent();
    }

    [HttpPut("leituras")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> MarcarTodasLidas(CancellationToken cancellationToken)
    {
        await service.MarcarTodasLidasAsync(cancellationToken);
        return NoContent();
    }
}
