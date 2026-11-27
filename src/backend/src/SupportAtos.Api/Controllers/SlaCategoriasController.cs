using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SupportAtos.Api.Authentication;
using SupportAtos.Application.DTOs;
using SupportAtos.Application.UseCases;

namespace SupportAtos.Api.Controllers;

[ApiController]
[Route("api/sla-categorias")]
public class SlaCategoriasController : ControllerBase
{
    private readonly ListarSlaCategoriasUseCase _listarSlaCategoriasUseCase;

    public SlaCategoriasController(ListarSlaCategoriasUseCase listarSlaCategoriasUseCase)
    {
        _listarSlaCategoriasUseCase = listarSlaCategoriasUseCase;
    }

    [HttpGet]
    [Authorize(Policy = AuthenticationSetup.PolicyPortalOuEquipe)]
    [ProducesResponseType(typeof(IReadOnlyList<SlaCategoriaDto>), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
    public async Task<IActionResult> Listar(CancellationToken cancellationToken)
        => Ok(await _listarSlaCategoriasUseCase.Handle(cancellationToken));
    /// <summary>Lista todas as configurações, inclusive inativas. Exclusivo do administrador JWT.</summary>
    [HttpGet("configuracoes")]
    [Authorize(Policy = AuthenticationSetup.PolicyEquipeAdmin)]
    [ProducesResponseType(typeof(IReadOnlyList<ConfiguracaoSlaDto>), 200)]
    public async Task<IActionResult> Configuracoes([FromServices] ConfigurarSlaUseCase useCase, CancellationToken ct)
    {
        Response.Headers.CacheControl = "no-store";
        return Ok(await useCase.Listar(ct));
    }

    /// <summary>Cadastra uma combinação única de produto, categoria e prioridade.</summary>
    [HttpPost("configuracoes")]
    [Authorize(Policy = AuthenticationSetup.PolicyEquipeAdmin)]
    [ProducesResponseType(typeof(ConfiguracaoSlaDto), 201)]
    [ProducesResponseType(typeof(ProblemDetails), 400)]
    [ProducesResponseType(typeof(ProblemDetails), 409)]
    public async Task<IActionResult> Criar([FromServices] ConfigurarSlaUseCase useCase, SalvarConfiguracaoSlaInput input, CancellationToken ct)
    {
        var regra = await useCase.Salvar(null, input, ct);
        return StatusCode(201, regra);
    }

    /// <summary>Altera prazos e situação com versão obrigatória. Preserva critérios e contratos existentes.</summary>
    [HttpPut("configuracoes/{id:int}")]
    [Authorize(Policy = AuthenticationSetup.PolicyEquipeAdmin)]
    [ProducesResponseType(typeof(ConfiguracaoSlaDto), 200)]
    [ProducesResponseType(typeof(ProblemDetails), 400)]
    [ProducesResponseType(typeof(ProblemDetails), 404)]
    [ProducesResponseType(typeof(ProblemDetails), 409)]
    public async Task<IActionResult> Atualizar(int id, [FromServices] ConfigurarSlaUseCase useCase, SalvarConfiguracaoSlaInput input, CancellationToken ct)
        => Ok(await useCase.Salvar(id, input, ct));
}
