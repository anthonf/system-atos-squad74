using SupportAtos.Domain.Entities;
using SupportAtos.Domain.Enums;

namespace SupportAtos.Application.DTOs;

// Projecoes sem mensagens, notas, anexos ou dados pessoais.
public record InteracaoSla(int Id, DateTime CriadoEm, bool? RespostaPublicaEquipeSla);
public record TransicaoSla(int Id, DateTime Data, string? Anterior, string? Novo);
public record EvidenciasSla(IReadOnlyList<InteracaoSla> Interacoes, IReadOnlyList<TransicaoSla> Transicoes)
{
    public static EvidenciasSla Vazia { get; } = new([], []);
    public static EvidenciasSla DeChamado(Chamado chamado) => new(
        chamado.Interacoes.Where(i => i.Tipo == TipoInteracao.Publica)
            .Select(i => new InteracaoSla(i.Id, i.CriadoEm, i.RespostaPublicaEquipeSla)).ToArray(),
        chamado.LogsAuditoria.Where(l => l.Acao == "StatusAlterado" && l.CampoAlterado == "status")
            .Select(l => new TransicaoSla(l.Id, l.Data, l.ValorAnterior, l.ValorNovo)).ToArray());
}
