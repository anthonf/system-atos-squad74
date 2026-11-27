using Microsoft.EntityFrameworkCore;
using System.Data;
using Npgsql;
using SupportAtos.Application.DTOs;
using SupportAtos.Application.Ports;
using SupportAtos.Domain.Entities;
using SupportAtos.Domain.Enums;
using SupportAtos.Infrastructure.Persistence;

namespace SupportAtos.Infrastructure.Repositories;

public sealed class EntregaAlertaSlaRepository(SupportAtosDbContext context) : IEntregaAlertaSlaRepository
{
    // O schema existente usa timestamp sem fuso com semantica UTC (mesmo contrato do DbContext).
    private static DateTime? Utc(DateTime? utc)
    {
        if (utc.HasValue && utc.Value.Kind != DateTimeKind.Utc) throw new ArgumentException("UTC obrigatorio.");
        return utc;
    }

    public async Task<LoteReservaSla> ReservarAsync(CanalAlertaSla canal, int limite, int maxTentativas,
        DateTime agora, DateTime reservadaAte, Func<ContextoEntregaSla, bool> elegivel, CancellationToken cancellationToken)
    {
        for (var tentativa = 0; ; tentativa++)
        {
            try { return await ReservarTentativaAsync(canal, limite, maxTentativas, agora, reservadaAte, elegivel, cancellationToken); }
            catch (PostgresException ex) when (ex.SqlState == PostgresErrorCodes.SerializationFailure && tentativa < 4)
            {
                // A transacao anterior foi desfeita; repetir a reserva e seguro.
                await Task.Delay(TimeSpan.FromMilliseconds(10 * (tentativa + 1)), cancellationToken);
            }
        }
    }

    private async Task<LoteReservaSla> ReservarTentativaAsync(CanalAlertaSla canal, int limite, int maxTentativas,
        DateTime agora, DateTime reservadaAte, Func<ContextoEntregaSla, bool> elegivel, CancellationToken cancellationToken)
    {
        var instante = Utc(agora);
        var validade = Utc(reservadaAte);
        await using var transaction = await context.Database.BeginTransactionAsync(IsolationLevel.RepeatableRead, cancellationToken);
        var reservadas = await context.EntregasAlertaSla.FromSqlInterpolated($"""
            WITH candidatas AS (
                SELECT e.id FROM alerta_sla_entrega e
                WHERE e.canal = {canal.ToString()} AND e.tentativas < {maxTentativas}
                  AND (e.status = 'Pendente'
                    OR (e.status = 'Falha' AND e.proxima_tentativa_em <= (CAST({instante} AS timestamptz) AT TIME ZONE 'UTC'))
                    OR (e.status = 'Reservada' AND e.reservada_ate <= (CAST({instante} AS timestamptz) AT TIME ZONE 'UTC')))
                ORDER BY e.criado_em, e.id LIMIT {limite}
                FOR UPDATE OF e SKIP LOCKED
            )
            UPDATE alerta_sla_entrega e SET status = 'Reservada', tentativas = e.tentativas + 1,
                token_reserva = gen_random_uuid(), reservada_ate = (CAST({validade} AS timestamptz) AT TIME ZONE 'UTC'), proxima_tentativa_em = NULL
            FROM candidatas WHERE e.id = candidatas.id RETURNING e.*
            """).AsNoTracking().ToListAsync(cancellationToken);
        if (reservadas.Count == 0)
        {
            await transaction.CommitAsync(cancellationToken);
            return new([], 0, 0);
        }
        var alertasIds = reservadas.Select(e => e.AlertaSlaId).Distinct().ToArray();
        var alertas = await context.AlertasSla.AsNoTracking().Where(a => alertasIds.Contains(a.Id))
            .ToDictionaryAsync(a => a.Id, cancellationToken);
        var chamadosIds = alertas.Values.Select(a => a.ChamadoId).Distinct().ToArray();
        var chamados = await context.Chamados.AsNoTracking().Where(c => chamadosIds.Contains(c.Id))
            .ToDictionaryAsync(c => c.Id, cancellationToken);
        var evidencias = await new ChamadoRepository(context).ObterEvidenciasSlaAsync(chamadosIds, cancellationToken);
        var destinatariosIds = reservadas.Select(e => e.DestinatarioId).Distinct().ToArray();
        var destinatarios = await context.Usuarios.AsNoTracking().Where(u => destinatariosIds.Contains(u.Id))
            .ToDictionaryAsync(u => u.Id, cancellationToken);
        var validas = new List<ContextoEntregaSla>();
        var cancelar = new List<Guid>();
        foreach (var entrega in reservadas)
        {
            var alerta = alertas[entrega.AlertaSlaId];
            var dados = new ContextoEntregaSla(entrega, alerta, chamados[alerta.ChamadoId],
                evidencias[alerta.ChamadoId], destinatarios[entrega.DestinatarioId]);
            if (elegivel(dados)) validas.Add(dados);
            else cancelar.Add(entrega.Id);
        }
        if (cancelar.Count > 0)
        {
            var ids = cancelar.ToArray();
            // Somente linhas reservadas nesta transacao (locks ainda mantidos). Tokens cancelados nao sao reutilizaveis.
            await context.Database.ExecuteSqlInterpolatedAsync($"""
                UPDATE alerta_sla_entrega SET status = 'Cancelada', token_reserva = NULL,
                    reservada_ate = NULL, proxima_tentativa_em = NULL
                WHERE id = ANY({ids}) AND status = 'Reservada'
                """, cancellationToken);
        }
        await transaction.CommitAsync(cancellationToken);
        return new(validas, reservadas.Count, cancelar.Count);
    }

    public async Task<bool> ConcluirAsync(Guid entregaId, Guid token, DateTime agora, DateTime? proximaTentativaEm,
        CancellationToken cancellationToken)
    {
        if (entregaId == Guid.Empty || token == Guid.Empty) return false;
        var instante = Utc(agora);
        var proxima = Utc(proximaTentativaEm);
        var status = proximaTentativaEm.HasValue ? "Falha" : "Enviada";
        // Nao muda um resultado terminal ja confirmado: repetir a mesma confirmacao e idempotente.
        var alterados = await context.Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE alerta_sla_entrega SET status = {status},
                enviada_em = CASE WHEN {status} = 'Enviada' THEN (CAST({instante} AS timestamptz) AT TIME ZONE 'UTC') ELSE NULL END,
                proxima_tentativa_em = (CAST({proxima} AS timestamptz) AT TIME ZONE 'UTC')
            WHERE id = {entregaId} AND token_reserva = {token}
              AND status = 'Reservada' AND reservada_ate > (CAST({instante} AS timestamptz) AT TIME ZONE 'UTC')
            """, cancellationToken);
        return alterados > 0 || await context.EntregasAlertaSla.AsNoTracking().AnyAsync(e => e.Id == entregaId
            && e.TokenReserva == token && e.Status == (proximaTentativaEm.HasValue ? StatusEntregaAlertaSla.Falha : StatusEntregaAlertaSla.Enviada), cancellationToken);
    }
}
