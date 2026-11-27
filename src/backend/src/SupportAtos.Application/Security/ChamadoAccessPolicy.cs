using SupportAtos.Application.Abstractions;
using SupportAtos.Application.Exceptions;
using SupportAtos.Domain.Entities;
using SupportAtos.Domain.Enums;

namespace SupportAtos.Application.Security;

/// <summary>
/// Regras de visibilidade de chamados por papel.
/// Admin e Supervisor acessam todos; Agente apenas os atribuídos a ele;
/// Cliente apenas os do próprio grupo empresarial.
/// </summary>
public static class ChamadoAccessPolicy
{
    public static bool PodeAcessar(Chamado chamado, PortalUserContext usuario)
        => usuario.Papel switch
        {
            PapelUsuario.Admin or PapelUsuario.Supervisor => true,
            PapelUsuario.Agente => chamado.AgenteId == usuario.UsuarioIdInterno,
            PapelUsuario.Cliente => usuario.GrupoEmpresaIdInterno.HasValue
                && chamado.GrupoEmpresaId == usuario.GrupoEmpresaIdInterno.Value,
            _ => false
        };

    /// <summary>
    /// Garante o acesso ao chamado. A negação usa 404 para não revelar a existência
    /// de chamados de outros agentes/grupos.
    /// </summary>
    public static void GarantirAcesso(
        Chamado chamado,
        PortalUserContext usuario,
        string? codigoPublico = null)
    {
        if (!PodeAcessar(chamado, usuario))
        {
            throw new NotFoundException(
                $"Chamado '{codigoPublico ?? chamado.CodigoPublico}' não encontrado.");
        }
    }
}
