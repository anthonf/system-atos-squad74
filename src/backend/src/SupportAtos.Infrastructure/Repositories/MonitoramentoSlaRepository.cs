using System.Data;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using SupportAtos.Application.DTOs;
using SupportAtos.Application.Ports;
using SupportAtos.Domain.Enums;
using SupportAtos.Infrastructure.Persistence;

namespace SupportAtos.Infrastructure.Repositories;

public sealed class MonitoramentoSlaRepository(SupportAtosDbContext context) : IMonitoramentoSlaRepository
{
    public async Task<LoteMonitoramentoSla> ObterLoteAsync(int depoisId, int tamanho, CancellationToken cancellationToken)
    {
        // As tres projecoes do chamado/evidencias enxergam o mesmo snapshot.
        await using var transaction = await context.Database.BeginTransactionAsync(IsolationLevel.RepeatableRead, cancellationToken);
        var chamados = await context.Chamados.AsNoTracking()
            .Where(c => c.Id > depoisId && c.Status != StatusChamado.Resolvido && c.Status != StatusChamado.Fechado)
            .OrderBy(c => c.Id).Take(tamanho).ToListAsync(cancellationToken);
        var evidencias = await new ChamadoRepository(context).ObterEvidenciasSlaAsync(chamados.Select(c => c.Id).ToArray(), cancellationToken);
        var supervisores = await context.Usuarios.AsNoTracking().Where(u => u.Papel == PapelUsuario.Supervisor)
            .OrderBy(u => u.Id).Select(u => u.Id).ToListAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return new(chamados, evidencias, supervisores);
    }

    public async Task<int> RegistrarAsync(IReadOnlyList<RegistroAlertaSla> registros, CancellationToken cancellationToken)
    {
        if (registros.Count == 0) return 0;
        var ids = registros.Select(r => r.Alerta.ChamadoId).Distinct().Order().ToArray();
        var payload = JsonSerializer.Serialize(registros.Select(r => new
        {
            id = r.Alerta.Id, chamado_id = r.Alerta.ChamadoId, dimensao = r.Alerta.Dimensao.ToString(),
            nivel = r.Alerta.Nivel.ToString(), prazo = r.Alerta.Prazo, avaliado_em = r.Alerta.AvaliadoEm,
            atualizado_em = r.AtualizadoEm, agente_id = r.AgenteId,
            entregas = r.Alerta.Entregas.Select(e => new { id = e.Id, destinatario_id = e.DestinatarioId, canal = e.Canal.ToString() })
        }));
        await using var transaction = await context.Database.BeginTransactionAsync(cancellationToken);
        // Ordem fixa evita deadlocks entre varreduras. O segundo comando verifica o estado APOS obter os locks.
        // Nenhum UPDATE e executado nos chamados; mudancas posteriores aguardam apenas esta transacao curta.
        await context.Chamados.FromSqlInterpolated($"SELECT * FROM chamado WHERE id = ANY({ids}) ORDER BY id FOR UPDATE")
            .AsNoTracking().ToListAsync(cancellationToken);
        var criados = await context.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO alerta_sla (id, chamado_id, dimensao, nivel, prazo, avaliado_em)
            SELECT r.id, r.chamado_id, r.dimensao, r.nivel, r.prazo, r.avaliado_em
            FROM jsonb_to_recordset(CAST({payload} AS jsonb)) AS r(
                id uuid, chamado_id int, dimensao text, nivel text, prazo timestamp, avaliado_em timestamp,
                atualizado_em timestamp, agente_id int)
            JOIN chamado c ON c.id = r.chamado_id
            WHERE c.status NOT IN ('Resolvido', 'Fechado')
              AND c.atualizado_em IS NOT DISTINCT FROM r.atualizado_em
              AND c.agente_id IS NOT DISTINCT FROM r.agente_id
            ORDER BY r.chamado_id, r.dimensao, r.nivel
            ON CONFLICT (chamado_id, dimensao, nivel) DO NOTHING
            """, cancellationToken);
        // Um segundo comando ve tambem eventos inseridos por execucoes concorrentes que venceram o conflito.
        await context.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO alerta_sla_entrega
                (id, alerta_sla_id, destinatario_id, canal, status, tentativas, criado_em)
            SELECT e.id, a.id, e.destinatario_id, e.canal, 'Pendente', 0, r.avaliado_em
            FROM jsonb_to_recordset(CAST({payload} AS jsonb)) AS r(
                chamado_id int, dimensao text, nivel text, avaliado_em timestamp,
                atualizado_em timestamp, agente_id int, entregas jsonb)
            JOIN chamado c ON c.id = r.chamado_id
            JOIN alerta_sla a ON a.chamado_id = r.chamado_id AND a.dimensao = r.dimensao AND a.nivel = r.nivel
            CROSS JOIN LATERAL jsonb_to_recordset(r.entregas) AS e(id uuid, destinatario_id int, canal text)
            JOIN usuario u ON u.id = e.destinatario_id
                AND (u.papel = 'Supervisor' OR (u.id = c.agente_id AND u.papel IN ('Agente', 'Admin')))
            WHERE c.status NOT IN ('Resolvido', 'Fechado')
              AND c.atualizado_em IS NOT DISTINCT FROM r.atualizado_em
              AND c.agente_id IS NOT DISTINCT FROM r.agente_id
            ORDER BY a.id, e.destinatario_id, e.canal
            ON CONFLICT (alerta_sla_id, destinatario_id, canal) DO NOTHING
            """, cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return criados;
    }
}
