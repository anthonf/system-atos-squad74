using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using SupportAtos.Application.DTOs;
using SupportAtos.Application.Exceptions;
using SupportAtos.Application.Ports;
using SupportAtos.Domain.Entities;
using SupportAtos.Infrastructure.Persistence;

namespace SupportAtos.Infrastructure.Repositories;

public sealed class ConfiguracaoSlaRepository(SupportAtosDbContext db) : IConfiguracaoSlaRepository
{
    private static ConfiguracaoSlaDto Dto(SlaCategoria s) => new(s.Id, s.Produto, s.Categoria, s.Prioridade, s.TempoResposta, s.TempoResolucao, s.Ativo, s.Versao);
    public async Task<IReadOnlyList<ConfiguracaoSlaDto>> ListarAsync(CancellationToken ct)
        => (await db.SlaCategorias.AsNoTracking().OrderBy(s => s.Produto).ThenBy(s => s.Categoria).ThenBy(s => s.Prioridade).ToListAsync(ct)).Select(Dto).ToList();

    public async Task<ConfiguracaoSlaDto> SalvarAsync(int? id, SalvarConfiguracaoSlaInput input, int usuarioId, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        // Serializa as raras alterações administrativas, inclusive inserções e verificações de cobertura.
        // Abertura e monitoramento continuam com leituras MVCC, sem bloqueio.
        await db.Database.ExecuteSqlRawAsync("LOCK TABLE sla_config IN SHARE ROW EXCLUSIVE MODE", ct);
        var regras = await db.SlaCategorias.ToListAsync(ct);
        var regra = id.HasValue ? regras.SingleOrDefault(s => s.Id == id) ?? throw new NotFoundException("Regra de SLA não encontrada.") : null;
        string? anterior = regra is null ? null : JsonSerializer.Serialize(Dto(regra));
        if (regra is not null)
        {
            if (input.Versao != regra.Versao) throw new ConflictException("A regra foi alterada. Atualize a lista antes de salvar.");
            if (regra.Produto != input.Produto || regra.Categoria != input.Categoria || regra.Prioridade != input.Prioridade)
                throw new ConflictException("Os critérios de uma regra existente são imutáveis. Cadastre outra combinação.");
            if (regra.Ativo && !input.Ativo && !regras.Any(s => s.Id != regra.Id && s.Ativo && s.Produto == regra.Produto && s.Categoria == regra.Categoria))
                throw new ConflictException("A categoria deve manter pelo menos uma regra ativa.");
            regra.AlterarTempos(input.TempoResposta, input.TempoResolucao);
            regra.DefinirAtivo(input.Ativo);
            regra.AvancarVersao();
        }
        else
        {
            // Normaliza apenas cadastros; edições preservam a grafia exata de registros legados.
            var produtoExistente = regras.FirstOrDefault(s => string.Equals(s.Produto, input.Produto, StringComparison.OrdinalIgnoreCase));
            if (produtoExistente is not null) input = input with { Produto = produtoExistente.Produto };
            var categoriaExistente = regras.FirstOrDefault(s => s.Produto == input.Produto && string.Equals(s.Categoria, input.Categoria, StringComparison.OrdinalIgnoreCase));
            if (categoriaExistente is not null) input = input with { Categoria = categoriaExistente.Categoria };
            if (regras.Any(s => string.Equals(s.Produto, input.Produto, StringComparison.OrdinalIgnoreCase)
                && string.Equals(s.Categoria, input.Categoria, StringComparison.OrdinalIgnoreCase) && s.Prioridade == input.Prioridade))
                throw new ConflictException("Já existe uma regra para este produto, categoria e prioridade (inclusive inativa).");
            regra = SlaCategoria.Criar(input.Produto, input.Categoria, input.Prioridade, input.TempoResposta, input.TempoResolucao, input.Ativo);
            db.SlaCategorias.Add(regra);
        }
        // Ambos os saves pertencem à mesma transação: o ID gerado também consta no snapshot auditado.
        await db.SaveChangesAsync(ct);
        db.LogsAuditoria.Add(LogAuditoria.RegistrarConfiguracaoSla(regra, usuarioId, anterior, JsonSerializer.Serialize(Dto(regra))));
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return Dto(regra);
    }
}
