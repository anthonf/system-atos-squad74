using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SupportAtos.Api.Authentication;
using SupportAtos.Application.Exceptions;
using SupportAtos.Application.Ports;

namespace SupportAtos.Api.Controllers;

[ApiController]
[Route("api/agentes/{agenteId:int}/especialidades")]
[Authorize(Policy = AuthenticationSetup.PolicyEquipeAdmin)]
public sealed class EspecialidadesController(IDistribuicaoRepository repository) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> Consultar(int agenteId, CancellationToken ct)
        => Ok(await repository.EspecialidadesAsync(agenteId, ct));

    [HttpPut]
    public async Task<IActionResult> Configurar(int agenteId, [FromBody] int[] categorias, CancellationToken ct)
    {
        if (categorias.Length > 1000 || categorias.Any(id => id <= 0))
            throw new ValidationException("Informe até 1000 IDs de categorias válidas.");
        await repository.ConfigurarEspecialidadesAsync(agenteId, categorias, ct);
        return NoContent();
    }
}
