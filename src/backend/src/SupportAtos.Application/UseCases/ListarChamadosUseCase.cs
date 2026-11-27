using SupportAtos.Application.Abstractions;
using SupportAtos.Application.DTOs;
using SupportAtos.Application.Mappings;
using SupportAtos.Application.Ports;
using SupportAtos.Application.Services;
using SupportAtos.Domain.Enums;

namespace SupportAtos.Application.UseCases;

/// <summary>
/// Fila de atendimento: admin/supervisor veem tudo, agente só os chamados atribuídos
/// a ele e cliente só os do próprio grupo.
/// </summary>
public class ListarChamadosUseCase
{
    private readonly ICurrentUser _currentUser;
    private readonly IChamadoRepository _chamadoRepository;

    public ListarChamadosUseCase(ICurrentUser currentUser, IChamadoRepository chamadoRepository)
    {
        _currentUser = currentUser;
        _chamadoRepository = chamadoRepository;
    }

    public async Task<IReadOnlyList<ChamadoDto>> Handle(FilaChamadosQuery filtro, CancellationToken cancellationToken = default)
    {
        var usuarioAtual = _currentUser.UsuarioAtual;

        // A restrição é aplicada antes da consulta ao repositório, portanto filtros
        // enviados pelo cliente HTTP não conseguem ampliar o escopo do agente.
        var filtroEfetivo = usuarioAtual.Papel switch
        {
            PapelUsuario.Cliente => filtro with
            {
                GrupoEmpresaId = usuarioAtual.GrupoEmpresaIdInterno!.Value
            },
            PapelUsuario.Agente => filtro with
            {
                AgenteId = usuarioAtual.UsuarioIdInterno,
                SemAgente = false
            },
            _ => filtro
        };

        var chamados = await _chamadoRepository.ListarFilaAsync(filtroEfetivo, cancellationToken);
        var evidencias = await _chamadoRepository.ObterEvidenciasSlaAsync(chamados.Select(c => c.Id).ToArray(), cancellationToken);
        var agora = DateTime.UtcNow;
        return chamados.Select(c => DtoMapper.ToDto(c,
            apuracaoSla: CalculadorSla.Calcular(c, evidencias[c.Id], agora))).ToList();
    }
}
