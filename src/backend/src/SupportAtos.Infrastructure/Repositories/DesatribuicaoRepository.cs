using Microsoft.EntityFrameworkCore;
using SupportAtos.Application.Ports;
using SupportAtos.Domain.Entities;
using SupportAtos.Domain.Enums;
using SupportAtos.Infrastructure.Persistence;
namespace SupportAtos.Infrastructure.Repositories;
public sealed class DesatribuicaoRepository(SupportAtosDbContext db) : IDesatribuicaoRepository
{
    public async Task<IReadOnlyList<SolicitacaoDesatribuicao>> ListarAsync(int? solicitante, string? codigo, CancellationToken ct)
    {
        var itens = await db.Set<SolicitacaoDesatribuicao>().AsNoTracking()
            .Where(p => (!solicitante.HasValue || p.SolicitanteId == solicitante) && (codigo == null || p.CodigoPublico == codigo))
            .OrderByDescending(p => p.CriadoEm).ToListAsync(ct);
        var ids = itens.Select(p => p.SolicitanteId).Concat(itens.Where(p => p.DecisorId.HasValue).Select(p => p.DecisorId!.Value)).Distinct().ToArray();
        var nomes = await db.Usuarios.AsNoTracking().Where(u => ids.Contains(u.Id)).ToDictionaryAsync(u => u.Id, u => u.Nome, ct);
        foreach (var p in itens) { p.SolicitanteNome = nomes.GetValueOrDefault(p.SolicitanteId); if (p.DecisorId.HasValue) p.DecisorNome = nomes.GetValueOrDefault(p.DecisorId.Value); }
        return itens;
    }
    public async Task<SolicitacaoDesatribuicao?> ObterAsync(Guid id, CancellationToken ct)
    {
        var p = await db.Set<SolicitacaoDesatribuicao>().FindAsync(new object[] { id }, ct);
        if (p != null) await db.Entry(p).ReloadAsync(ct);
        return p;
    }
    public Task<bool> PendenteAsync(int chamado, CancellationToken ct)
        => db.Set<SolicitacaoDesatribuicao>().AnyAsync(p => p.ChamadoId == chamado && p.Estado == EstadoDesatribuicao.Pendente, ct);
    public void Adicionar(SolicitacaoDesatribuicao p) => db.Add(p);
    public void Notificar(int usuario, string codigo, string evento, string chave)
        => db.Add(new NotificacaoDesatribuicao(usuario, codigo, evento, chave));
    public async Task NotificarGestoresAsync(string codigo, string evento, string chave, CancellationToken ct)
    {
        var gestores = await db.Usuarios.Where(u => u.Papel == PapelUsuario.Admin || u.Papel == PapelUsuario.Supervisor)
            .Select(u => u.Id).ToListAsync(ct);
        foreach (var gestor in gestores) Notificar(gestor, codigo, evento, chave);
    }
    public async Task<IReadOnlyList<NotificacaoDesatribuicao>> NotificacoesAsync(int usuario, CancellationToken ct)
        => await db.Set<NotificacaoDesatribuicao>().AsNoTracking().Where(n => n.UsuarioId == usuario)
            .OrderByDescending(n => n.CriadoEm).Take(100).ToListAsync(ct);
    public async Task LerAsync(Guid id, int usuario, CancellationToken ct)
    {
        await db.Set<NotificacaoDesatribuicao>().Where(n => n.Id == id && n.UsuarioId == usuario && n.LidaEm == null)
            .ExecuteUpdateAsync(s => s.SetProperty(n => n.LidaEm, DateTime.UtcNow), ct);
    }
}
