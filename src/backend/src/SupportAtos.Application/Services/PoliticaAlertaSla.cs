using SupportAtos.Application.DTOs;
using SupportAtos.Domain.Entities;
using SupportAtos.Domain.Enums;

namespace SupportAtos.Application.Services;

// A mesma politica e usada na geracao e na revalidacao; cumprimento permanece no CalculadorSla.
public static class PoliticaAlertaSla
{
    public static NivelAlertaSla? ObterNivel(Chamado chamado, ResultadoPrazoSlaDto resultado)
    {
        if (chamado.Status is StatusChamado.Resolvido or StatusChamado.Fechado
            || resultado.MomentoEfetivo.HasValue || resultado.Prazo is not DateTime prazo) return null;
        return resultado.Estado switch
        {
            EstadoSla.Violado => NivelAlertaSla.Estouro,
            EstadoSla.Pendente when prazo > chamado.CriadoEm
                && resultado.AntecedenciaSegundos <= (prazo - chamado.CriadoEm).TotalSeconds * 0.2
                => NivelAlertaSla.Preventivo,
            _ => null
        };
    }
}
