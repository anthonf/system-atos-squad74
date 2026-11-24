using SupportAtos.Application.DTOs;
using SupportAtos.Domain.Entities;
using SupportAtos.Domain.Enums;

namespace SupportAtos.Application.Services;

/// <summary>Apuracao do SLA original, sem alterar dados, vencimentos ou auditoria.</summary>
public static class CalculadorSla
{
    public static ApuracaoSlaDto Calcular(Chamado chamado, DateTime agora)
        => Calcular(chamado, EvidenciasSla.DeChamado(chamado), agora);

    public static ApuracaoSlaDto Calcular(Chamado chamado, EvidenciasSla evidencias, DateTime agora)
    {
        if (agora.Kind != DateTimeKind.Utc) throw new ArgumentException("A avaliacao deve usar UTC.", nameof(agora));
        var interacoes = evidencias.Interacoes.OrderBy(i => i.CriadoEm).ThenBy(i => i.Id).ToArray();
        var primeira = interacoes.FirstOrDefault(i => i.RespostaPublicaEquipeSla == true);
        var respostaConfiavel = chamado.HistoricoSlaCompleto
            && interacoes.TakeWhile(i => i != primeira).All(i => i.RespostaPublicaEquipeSla.HasValue)
            && interacoes.All(i => i.CriadoEm >= chamado.CriadoEm && i.CriadoEm <= agora);
        var resposta = Apurar(chamado.SlaPrazoResposta, respostaConfiavel ? primeira?.CriadoEm : null,
            agora, respostaConfiavel ? null : "HistoricoInsuficiente");

        var ciclos = new List<CicloSlaDto> { new(1, chamado.CriadoEm) };
        var estadoAnterior = StatusChamado.Aberto;
        var historicoConfiavel = chamado.HistoricoSlaCompleto && chamado.CriadoEm <= agora;
        foreach (var evento in evidencias.Transicoes.OrderBy(l => l.Data).ThenBy(l => l.Id))
        {
            if (!Enum.TryParse<StatusChamado>(evento.Anterior, out var anterior) || !Enum.IsDefined(anterior)
                || !Enum.TryParse<StatusChamado>(evento.Novo, out var novo) || !Enum.IsDefined(novo)
                || anterior == novo || evento.Data < chamado.CriadoEm || evento.Data > agora)
            {
                historicoConfiavel = false;
                continue;
            }
            // Preserva eventos observados mesmo quando ha lacunas, sem atestar o SLA original.
            if (anterior != estadoAnterior) historicoConfiavel = false;
            if ((anterior == StatusChamado.Resolvido && novo is StatusChamado.Aberto or StatusChamado.EmAndamento)
                || (anterior == StatusChamado.Fechado && novo == StatusChamado.Aberto))
            {
                ciclos[^1] = ciclos[^1] with { ReabertoEm = evento.Data };
                ciclos.Add(new(ciclos.Count + 1, evento.Data));
            }
            if (novo == StatusChamado.Resolvido) ciclos[^1] = ciclos[^1] with { ResolvidoEm = evento.Data };
            if (novo == StatusChamado.Fechado) ciclos[^1] = ciclos[^1] with { FechadoEm = evento.Data };
            estadoAnterior = novo;
        }
        historicoConfiavel &= estadoAnterior == chamado.Status;
        var resolvido = ciclos.FirstOrDefault(c => c.ResolvidoEm.HasValue)?.ResolvidoEm;
        var motivo = !historicoConfiavel ? "HistoricoInsuficiente"
            : resolvido is null && chamado.Status == StatusChamado.Fechado ? "FechamentoSemResolucao" : null;
        var resolucao = Apurar(chamado.SlaPrazo == default ? null : chamado.SlaPrazo,
            historicoConfiavel ? resolvido : null, agora, motivo);
        return new(agora, resposta, resolucao, respostaConfiavel && historicoConfiavel, ciclos);
    }

    private static ResultadoPrazoSlaDto Apurar(DateTime? prazo, DateTime? evento, DateTime agora, string? motivo)
    {
        if (prazo is null || prazo == default(DateTime)) motivo = "PrazoAusente";
        if (motivo is not null) return new(prazo, evento, EstadoSla.Indeterminado, null, null, motivo);
        var diferenca = ((evento ?? agora) - prazo!.Value).TotalSeconds;
        var estado = evento.HasValue ? (diferenca <= 0 ? EstadoSla.Cumprido : EstadoSla.Violado)
            : diferenca <= 0 ? EstadoSla.Pendente : EstadoSla.Violado;
        return new(prazo, evento, estado, Math.Max(0, diferenca), Math.Max(0, -diferenca));
    }
}
