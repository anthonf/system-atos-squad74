using System.Data;
using Microsoft.EntityFrameworkCore;
using SupportAtos.Application.DTOs;
using SupportAtos.Application.Ports;
using SupportAtos.Domain.Enums;
using SupportAtos.Infrastructure.Persistence;

namespace SupportAtos.Infrastructure.Repositories;

public sealed class InatividadeClienteRepository(SupportAtosDbContext context) : IInatividadeClienteRepository
{
    public async Task<LoteInatividadeCliente> ExecutarLoteAsync(int depoisId, int tamanho, DateTime limite,
        Func<ContextoInatividadeCliente, bool> aplicar, CancellationToken cancellationToken)
    {
        if (limite.Kind != DateTimeKind.Utc) throw new ArgumentException("UTC obrigatorio.");
        if (depoisId < 0 || tamanho is < 1 or > 1000) throw new ArgumentOutOfRangeException(nameof(tamanho));
        await using var transaction = await context.Database.BeginTransactionAsync(IsolationLevel.ReadCommitted, cancellationToken);
        var chamados = await context.Chamados.FromSqlInterpolated($"""
            SELECT c.* FROM chamado c
            WHERE c.id > {depoisId} AND c.status = 'AguardandoCliente'
              AND c.aguardando_desde <= (CAST({limite} AS timestamptz) AT TIME ZONE 'UTC')
            ORDER BY c.id LIMIT {tamanho} FOR UPDATE OF c SKIP LOCKED
            """).ToListAsync(cancellationToken);
        if (chamados.Count == 0) { await transaction.CommitAsync(cancellationToken); return new(0, depoisId, []); }
        var ids = chamados.Select(c => c.Id).ToArray();
        var transicoes = await context.LogsAuditoria.AsNoTracking()
            .Where(l => l.ChamadoId.HasValue && ids.Contains(l.ChamadoId.Value) && l.Acao == "StatusAlterado" && l.CampoAlterado == "status")
            .GroupBy(l => l.ChamadoId).Select(g => g.OrderByDescending(l => l.Data).ThenByDescending(l => l.Id).First())
            .ToDictionaryAsync(l => l.ChamadoId!.Value, cancellationToken);
        // Sem carregar mensagens/notas; o autor original tambem protege contra mudancas posteriores de papel.
        var respondidos = (await context.Interacoes.AsNoTracking()
            .Where(i => ids.Contains(i.ChamadoId) && i.Tipo == TipoInteracao.Publica
                && (i.UsuarioId == i.Chamado!.UsuarioId || i.Usuario!.Papel == PapelUsuario.Cliente)
                && i.CriadoEm >= i.Chamado!.AguardandoDesde)
            .Select(i => i.ChamadoId).Distinct().ToListAsync(cancellationToken)).ToHashSet();
        var fechados = new List<WebhookEvent>();
        foreach (var chamado in chamados)
        {
            var ultimaEntrada = transicoes.TryGetValue(chamado.Id, out var log) && log.ValorNovo == "AguardandoCliente" ? log.Data : (DateTime?)null;
            if (aplicar(new(chamado, ultimaEntrada, respondidos.Contains(chamado.Id))))
                fechados.Add(WebhookEvent.De(chamado, WebhookEvent.EventoFechado));
        }
        await context.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return new(chamados.Count, chamados[^1].Id, fechados);
    }
}
