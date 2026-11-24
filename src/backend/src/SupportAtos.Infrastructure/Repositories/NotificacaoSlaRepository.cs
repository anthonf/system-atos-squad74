using System.Data;
using Microsoft.EntityFrameworkCore;
using SupportAtos.Application.DTOs;
using SupportAtos.Application.Ports;
using SupportAtos.Domain.Entities;
using SupportAtos.Domain.Enums;
using SupportAtos.Infrastructure.Persistence;

namespace SupportAtos.Infrastructure.Repositories;

public sealed class NotificacaoSlaRepository(SupportAtosDbContext context) : INotificacaoSlaRepository
{
    private IQueryable<EntregaAlertaSla> DoUsuario(int destinatarioId) => context.EntregasAlertaSla
        .Where(e => e.DestinatarioId == destinatarioId && e.Canal == CanalAlertaSla.Painel);

    public async Task<PaginaNotificacoesSlaDto> ListarAsync(int destinatarioId, int pagina, int tamanho, CancellationToken cancellationToken)
    {
        // Pagina e contadores do mesmo snapshot, incluindo registros historicos de chamados concluidos.
        await using var transaction = await context.Database.BeginTransactionAsync(IsolationLevel.RepeatableRead, cancellationToken);
        var entregas = DoUsuario(destinatarioId).AsNoTracking();
        var total = await entregas.CountAsync(cancellationToken);
        var naoLidas = await entregas.CountAsync(e => e.LidaEm == null, cancellationToken);
        var itens = await (from entrega in entregas
            join alerta in context.AlertasSla on entrega.AlertaSlaId equals alerta.Id
            join chamado in context.Chamados on alerta.ChamadoId equals chamado.Id
            orderby entrega.CriadoEm descending, entrega.Id descending
            select new NotificacaoSlaDto(entrega.Id, chamado.CodigoPublico, alerta.Dimensao, alerta.Nivel,
                alerta.Prazo, entrega.CriadoEm, entrega.LidaEm, entrega.Status == StatusEntregaAlertaSla.Cancelada))
            .Skip((pagina - 1) * tamanho).Take(tamanho).ToListAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return new(itens, pagina, tamanho, total, naoLidas);
    }

    public Task<int> ContarNaoLidasAsync(int destinatarioId, CancellationToken cancellationToken)
        => DoUsuario(destinatarioId).CountAsync(e => e.LidaEm == null, cancellationToken);

    public async Task<bool> MarcarLidaAsync(int destinatarioId, Guid id, DateTime agora, CancellationToken cancellationToken)
        => await DoUsuario(destinatarioId).Where(e => e.Id == id)
            .ExecuteUpdateAsync(s => s.SetProperty(e => e.LidaEm, e => e.LidaEm ?? agora), cancellationToken) > 0;

    public async Task MarcarTodasLidasAsync(int destinatarioId, DateTime agora, CancellationToken cancellationToken)
        => await DoUsuario(destinatarioId).Where(e => e.LidaEm == null && e.CriadoEm <= agora)
            .ExecuteUpdateAsync(s => s.SetProperty(e => e.LidaEm, agora), cancellationToken);
}
