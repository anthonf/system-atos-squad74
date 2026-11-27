using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SupportAtos.Api.Authentication;
using SupportAtos.Application.Abstractions;
using SupportAtos.Application.Ports;
using SupportAtos.Application.Services;
namespace SupportAtos.Api.Controllers;

[ApiController]
[Authorize(Policy = AuthenticationSetup.PolicyEquipe)]
[Route("api/desatribuicoes")]
public sealed class DesatribuicaoController(DesatribuicaoService service) : ControllerBase
{
    public sealed record SolicitarInput([Required, StringLength(2000, MinimumLength = 1)] string Justificativa);
    public sealed record DecidirInput([Required] bool? Aceitar);
    [HttpGet]
    public async Task<IActionResult> Listar([FromQuery] string? codigo, CancellationToken ct)
        => Ok(await service.ListarAsync(codigo, ct));
    [HttpPost("chamados/{codigo}")]
    public async Task<IActionResult> Solicitar(string codigo, SolicitarInput input, CancellationToken ct)
        => StatusCode(201, await service.SolicitarAsync(codigo, input.Justificativa, ct));
    [HttpPut("{id:guid}/decisao")]
    [Authorize(Policy = AuthenticationSetup.PolicyAtribuicao)]
    public async Task<IActionResult> Decidir(Guid id, DecidirInput input, CancellationToken ct)
        => Ok(await service.DecidirAsync(id, input.Aceitar!.Value, ct));
    [HttpGet("notificacoes")]
    public async Task<IActionResult> Notificacoes([FromServices] IDesatribuicaoRepository repository, [FromServices] ICurrentUser user, CancellationToken ct)
    {
        Response.Headers.CacheControl = "no-store";
        return Ok(await repository.NotificacoesAsync(user.UsuarioAtual.UsuarioIdInterno, ct));
    }
    [HttpPut("notificacoes/{id:guid}/leitura")]
    public async Task<IActionResult> Ler(Guid id, [FromServices] IDesatribuicaoRepository repository, [FromServices] ICurrentUser user, CancellationToken ct)
    {
        await repository.LerAsync(id, user.UsuarioAtual.UsuarioIdInterno, ct); return NoContent();
    }
}
