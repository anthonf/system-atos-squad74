using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using SupportAtos.Api.Authentication;
using SupportAtos.Application.DTOs;
using SupportAtos.Application.UseCases;
using SupportAtos.Domain.Enums;

namespace SupportAtos.Api.Controllers;

[ApiController]
[Route("api/chamados")]
public class ChamadosController : ControllerBase
{
    private readonly AbrirChamadoPortalUseCase _abrirChamadoPortalUseCase;
    private readonly CriarChamadoUseCase _criarChamadoUseCase;
    private readonly ConsultarChamadoUseCase _consultarChamadoUseCase;
    private readonly ListarChamadosUseCase _listarChamadosUseCase;
    private readonly ResponderChamadoUseCase _responderChamadoUseCase;
    private readonly MudarStatusChamadoUseCase _mudarStatusChamadoUseCase;
    private readonly AtribuirAgenteUseCase _atribuirAgenteUseCase;
    private readonly AdicionarAnexosUseCase _adicionarAnexosUseCase;
    private readonly BaixarAnexoUseCase _baixarAnexoUseCase;

    public ChamadosController(
        AbrirChamadoPortalUseCase abrirChamadoPortalUseCase,
        CriarChamadoUseCase criarChamadoUseCase,
        ConsultarChamadoUseCase consultarChamadoUseCase,
        ListarChamadosUseCase listarChamadosUseCase,
        ResponderChamadoUseCase responderChamadoUseCase,
        MudarStatusChamadoUseCase mudarStatusChamadoUseCase,
        AtribuirAgenteUseCase atribuirAgenteUseCase,
        AdicionarAnexosUseCase adicionarAnexosUseCase,
        BaixarAnexoUseCase baixarAnexoUseCase)
    {
        _abrirChamadoPortalUseCase = abrirChamadoPortalUseCase;
        _criarChamadoUseCase = criarChamadoUseCase;
        _consultarChamadoUseCase = consultarChamadoUseCase;
        _listarChamadosUseCase = listarChamadosUseCase;
        _responderChamadoUseCase = responderChamadoUseCase;
        _mudarStatusChamadoUseCase = mudarStatusChamadoUseCase;
        _atribuirAgenteUseCase = atribuirAgenteUseCase;
        _adicionarAnexosUseCase = adicionarAnexosUseCase;
        _baixarAnexoUseCase = baixarAnexoUseCase;
    }

    [HttpPost]
    [Authorize(Policy = AuthenticationSetup.PolicyPortal)]
    [ProducesResponseType(typeof(ChamadoDto), StatusCodes.Status201Created)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status409Conflict)]
    public async Task<IActionResult> CriarChamado(
        [FromBody] AbrirChamadoPortalInput input,
        CancellationToken cancellationToken)
    {
        var chamado = await _abrirChamadoPortalUseCase.Handle(input, cancellationToken);
        return CreatedAtAction(nameof(ConsultarChamado), new { codigoPublico = chamado.CodigoPublico }, chamado);
    }

    [HttpPost("interno")]
    [Authorize(Policy = AuthenticationSetup.PolicyEquipeAdmin)]
    [ProducesResponseType(typeof(ChamadoDto), StatusCodes.Status201Created)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status409Conflict)]
    public async Task<IActionResult> CriarChamadoInterno(
        [FromBody] CriarChamadoInput input,
        CancellationToken cancellationToken)
    {
        var chamado = await _criarChamadoUseCase.Handle(input, cancellationToken);
        return CreatedAtAction(nameof(ConsultarChamado), new { codigoPublico = chamado.CodigoPublico }, chamado);
    }

    // Cliente autenticado abre chamado com a própria identidade e grupo de empresa.
    [HttpPost("cliente")]
    [Authorize(Policy = AuthenticationSetup.PolicyCliente)]
    [ProducesResponseType(typeof(ChamadoDto), StatusCodes.Status201Created)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
    public async Task<IActionResult> CriarChamadoCliente(
        [FromBody] CriarChamadoInput input,
        CancellationToken cancellationToken)
    {
        var chamado = await _criarChamadoUseCase.Handle(input, cancellationToken);
        return CreatedAtAction(nameof(ConsultarChamado), new { codigoPublico = chamado.CodigoPublico }, chamado);
    }

    [HttpGet]
    [Authorize(Policy = AuthenticationSetup.PolicyPortalOuEquipe)]
    [ProducesResponseType(typeof(IReadOnlyList<ChamadoDto>), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
    public async Task<IActionResult> ListarFila(
        [FromQuery] StatusChamado? status,
        [FromQuery] string? categoria,
        [FromQuery] string? produto,
        [FromQuery] int? agenteId,
        [FromQuery] int? grupoEmpresaId,
        [FromQuery] bool? semAgente,
        CancellationToken cancellationToken)
    {
        var chamados = await _listarChamadosUseCase.Handle(
            new FilaChamadosQuery(status, categoria, produto, agenteId, grupoEmpresaId, semAgente),
            cancellationToken);
        return Ok(chamados);
    }

    [HttpGet("{codigoPublico}")]
    [Authorize(Policy = AuthenticationSetup.PolicyPortalOuEquipe)]
    [ProducesResponseType(typeof(ChamadoDetalheDto), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> ConsultarChamado(string codigoPublico, CancellationToken cancellationToken)
    {
        var detalhe = await _consultarChamadoUseCase.Handle(codigoPublico, cancellationToken);
        return Ok(detalhe);
    }

    [HttpPost("{codigoPublico}/interacoes")]
    [Authorize(Policy = AuthenticationSetup.PolicyPortalOuEquipe)]
    [ProducesResponseType(typeof(InteracaoDto), StatusCodes.Status201Created)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> ResponderChamado(
        string codigoPublico,
        [FromBody] ResponderChamadoInput input,
        CancellationToken cancellationToken)
    {
        var interacao = await _responderChamadoUseCase.Handle(codigoPublico, input, cancellationToken);
        return CreatedAtAction(nameof(ConsultarChamado), new { codigoPublico }, interacao);
    }

    [HttpPatch("{codigoPublico}/status")]
    [Authorize(Policy = AuthenticationSetup.PolicyPortalOuEquipe)]
    [ProducesResponseType(typeof(ChamadoDto), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> MudarStatus(
        string codigoPublico,
        [FromBody] MudarStatusInput input,
        CancellationToken cancellationToken)
    {
        var chamado = await _mudarStatusChamadoUseCase.Handle(codigoPublico, input, cancellationToken);
        return Ok(chamado);
    }

    [HttpPatch("{codigoPublico}/atribuir")]
    [Authorize(Policy = AuthenticationSetup.PolicyAtribuicao)]
    [ProducesResponseType(typeof(ChamadoDto), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> AtribuirAgente(
        string codigoPublico,
        [FromBody] AtribuirAgenteInput input,
        CancellationToken cancellationToken)
    {
        var chamado = await _atribuirAgenteUseCase.Handle(codigoPublico, input, cancellationToken);
        return Ok(chamado);
    }

    [HttpPost("{codigoPublico}/anexos")]
    [Authorize(Policy = AuthenticationSetup.PolicyPortalOuEquipe)]
    [EnableRateLimiting("anexos")]
    [Consumes("multipart/form-data")]
    [ProducesResponseType(typeof(IReadOnlyList<AnexoDto>), StatusCodes.Status201Created)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status413PayloadTooLarge)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status415UnsupportedMediaType)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status429TooManyRequests)]
    public async Task<IActionResult> AdicionarAnexos(
        string codigoPublico,
        [FromForm] List<IFormFile> arquivos,
        [FromForm] int? interacaoId,
        CancellationToken cancellationToken)
    {
        var uploads = arquivos.Select(arquivo => new ArquivoUpload(
            arquivo.FileName,
            arquivo.ContentType,
            arquivo.Length,
            arquivo.OpenReadStream)).ToList();

        var anexos = await _adicionarAnexosUseCase.Handle(codigoPublico, uploads, interacaoId, cancellationToken);
        return StatusCode(StatusCodes.Status201Created, anexos);
    }

    [HttpGet("{codigoPublico}/anexos/{anexoId:int}")]
    [Authorize(Policy = AuthenticationSetup.PolicyPortalOuEquipe)]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> BaixarAnexo(
        string codigoPublico,
        int anexoId,
        CancellationToken cancellationToken)
    {
        var (stream, nomeArquivo, tipoMime) = await _baixarAnexoUseCase.Handle(
            codigoPublico, anexoId, cancellationToken);

        Response.Headers.CacheControl = "private, no-store";
        return File(stream, tipoMime, nomeArquivo, enableRangeProcessing: false);
    }
}
