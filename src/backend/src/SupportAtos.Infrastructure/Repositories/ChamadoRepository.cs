using Microsoft.EntityFrameworkCore;
using SupportAtos.Application.DTOs;
using SupportAtos.Application.Ports;
using SupportAtos.Domain.Entities;
using SupportAtos.Domain.Enums;
using SupportAtos.Infrastructure.Persistence;

namespace SupportAtos.Infrastructure.Repositories;

public class ChamadoRepository : IChamadoRepository
{
    private readonly SupportAtosDbContext _context;

    public ChamadoRepository(SupportAtosDbContext context)
    {
        _context = context;
    }

    public async Task<IAtualizacaoChamado> BloquearAtualizacaoAsync(string codigoPublico, CancellationToken cancellationToken = default)
    {
        var transaction = await _context.Database.BeginTransactionAsync(System.Data.IsolationLevel.ReadCommitted, cancellationToken);
        try
        {
            await _context.Database.ExecuteSqlInterpolatedAsync(
                $"SELECT id FROM chamado WHERE codigo_publico = {codigoPublico} FOR UPDATE", cancellationToken);
            return new AtualizacaoChamado(transaction);
        }
        catch { await transaction.DisposeAsync(); throw; }
    }

    public Task<Chamado?> GetByIdAsync(int id, CancellationToken cancellationToken = default)
        => _context.Chamados.FirstOrDefaultAsync(c => c.Id == id, cancellationToken);

    public Task<Chamado?> GetByCodigoPublicoAsync(string codigoPublico, CancellationToken cancellationToken = default)
        => _context.Chamados.FirstOrDefaultAsync(c => c.CodigoPublico == codigoPublico, cancellationToken);

    public Task<Chamado?> GetByCodigoPublicoComHistoricoAsync(string codigoPublico, CancellationToken cancellationToken = default)
        => _context.Chamados
            .Include(c => c.Usuario)
            .Include(c => c.GrupoEmpresa)
            .Include(c => c.Agente)
            .Include(c => c.LogsAuditoria.OrderBy(l => l.Data).ThenBy(l => l.Id))
            .Include(c => c.Interacoes)
                .ThenInclude(i => i.Anexos)
            .Include(c => c.Interacoes)
                .ThenInclude(i => i.Usuario)
            .FirstOrDefaultAsync(c => c.CodigoPublico == codigoPublico, cancellationToken);

    public Task<bool> CodigoPublicoExisteAsync(string codigoPublico, CancellationToken cancellationToken = default)
        => _context.Chamados.AnyAsync(c => c.CodigoPublico == codigoPublico, cancellationToken);

    public async Task AddAsync(Chamado chamado, CancellationToken cancellationToken = default)
        => await _context.Chamados.AddAsync(chamado, cancellationToken);

    public async Task<IReadOnlyList<Chamado>> ListarFilaAsync(
        FilaChamadosQuery filtro,
        CancellationToken cancellationToken = default)
    {
        var query = _context.Chamados
            .AsNoTracking()
            .Include(c => c.Usuario)
            .Include(c => c.GrupoEmpresa)
            .Include(c => c.Agente)
            .AsQueryable();

        if (filtro.Status.HasValue)
        {
            query = query.Where(c => c.Status == filtro.Status.Value);
        }

        if (!string.IsNullOrWhiteSpace(filtro.Categoria))
        {
            query = query.Where(c => c.Categoria == filtro.Categoria);
        }

        if (!string.IsNullOrWhiteSpace(filtro.Produto))
        {
            query = query.Where(c => c.Produto == filtro.Produto);
        }

        if (filtro.AgenteId.HasValue)
        {
            query = query.Where(c => c.AgenteId == filtro.AgenteId.Value);
        }

        if (filtro.GrupoEmpresaId.HasValue)
        {
            query = query.Where(c => c.GrupoEmpresaId == filtro.GrupoEmpresaId.Value);
        }

        if (filtro.SemAgente == true)
        {
            query = query.Where(c => c.AgenteId == null);
        }

        return await query
            .OrderBy(c => c.SlaPrazo)
            .ThenBy(c => c.CriadoEm)
            .ToListAsync(cancellationToken);
    }

    public Task<int> ContarAbertosPorAgenteAsync(int agenteId, CancellationToken cancellationToken = default)
        => _context.Chamados.CountAsync(
            c => c.AgenteId == agenteId && (c.Status == StatusChamado.Aberto || c.Status == StatusChamado.EmAndamento),
            cancellationToken);

    public async Task<IReadOnlyDictionary<int, EvidenciasSla>> ObterEvidenciasSlaAsync(
        IReadOnlyCollection<int> chamadoIds, CancellationToken cancellationToken = default)
    {
        if (chamadoIds.Count == 0) return new Dictionary<int, EvidenciasSla>();
        var ids = chamadoIds.Distinct().ToArray();
        var interacoes = await _context.Interacoes.AsNoTracking()
            .Where(i => ids.Contains(i.ChamadoId) && i.Tipo == TipoInteracao.Publica)
            .Select(i => new { i.ChamadoId, Evidencia = new InteracaoSla(i.Id, i.CriadoEm, i.RespostaPublicaEquipeSla) })
            .ToListAsync(cancellationToken);
        var transicoes = await _context.LogsAuditoria.AsNoTracking()
            .Where(l => l.ChamadoId.HasValue && ids.Contains(l.ChamadoId.Value) && l.Acao == "StatusAlterado" && l.CampoAlterado == "status")
            .Select(l => new { l.ChamadoId, Evidencia = new TransicaoSla(l.Id, l.Data, l.ValorAnterior, l.ValorNovo) })
            .ToListAsync(cancellationToken);
        var porInteracao = interacoes.ToLookup(i => i.ChamadoId, i => i.Evidencia);
        var porTransicao = transicoes.ToLookup(l => l.ChamadoId, l => l.Evidencia);
        return ids.ToDictionary(id => id, id => new EvidenciasSla(porInteracao[id].ToArray(), porTransicao[id].ToArray()));
    }
}
