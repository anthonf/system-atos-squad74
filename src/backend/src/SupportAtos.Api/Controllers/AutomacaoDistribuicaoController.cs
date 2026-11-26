using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SupportAtos.Api.Authentication;
using SupportAtos.Application.Services;

namespace SupportAtos.Api.Controllers;

[ApiController]
[Route("api/automacao/distribuicao")]
[Authorize(Policy = AuthenticationSetup.PolicyAutomacao)]
public sealed class AutomacaoDistribuicaoController(DistribuicaoService service) : ControllerBase
{
    public sealed record RecuperarInput(int DepoisId = 0, int Tamanho = 100);

    [HttpPost("chamados/{codigoPublico}")]
    [ProducesResponseType(typeof(ResultadoDistribuicao), StatusCodes.Status200OK)]
    public async Task<IActionResult> Atribuir(string codigoPublico, CancellationToken ct)
        => Ok(await service.AtribuirAsync(codigoPublico, ct));

    [HttpPost("recuperacoes")]
    [ProducesResponseType(typeof(LoteDistribuicao), StatusCodes.Status200OK)]
    public async Task<IActionResult> Recuperar(RecuperarInput input, CancellationToken ct)
        => Ok(await service.RecuperarAsync(input.DepoisId, input.Tamanho, ct));
}
