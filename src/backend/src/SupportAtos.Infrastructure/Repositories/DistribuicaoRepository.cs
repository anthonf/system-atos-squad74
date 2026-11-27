using Microsoft.EntityFrameworkCore;
using SupportAtos.Application.Exceptions;
using SupportAtos.Application.Ports;
using SupportAtos.Domain.Entities;
using SupportAtos.Domain.Enums;
using SupportAtos.Infrastructure.Persistence;

namespace SupportAtos.Infrastructure.Repositories;

public sealed class DistribuicaoRepository(SupportAtosDbContext context) : IDistribuicaoRepository
{
    public async Task<Chamado?> ExecutarAsync(string codigo, Func<Chamado, Task> aplicar, CancellationToken ct)
    {
        await using var tx = await context.Database.BeginTransactionAsync(ct);
        // Lock transacional compartilhado entre instâncias. Evita seleções com carga obsoleta.
        await context.Database.ExecuteSqlRawAsync("SELECT pg_advisory_xact_lock(7403)", ct);
        var chamado = (await context.Chamados.FromSqlInterpolated(
            $"SELECT * FROM chamado WHERE codigo_publico = {codigo} FOR UPDATE").ToListAsync(ct)).SingleOrDefault();
        if (chamado is not null)
        {
            // O mesmo DbContext pode ter carregado a fila antes de obter o lock.
            await context.Entry(chamado).ReloadAsync(ct);
            await aplicar(chamado);
            await context.SaveChangesAsync(ct);
        }
        await tx.CommitAsync(ct);
        return chamado;
    }

    public async Task<IReadOnlyList<int>> ExcluidosAsync(int chamadoId, CancellationToken ct)
        => await context.Set<SolicitacaoDesatribuicao>().Where(p => p.ChamadoId == chamadoId && p.Estado == EstadoDesatribuicao.Aceita)
            .Select(p => p.SolicitanteId).Distinct().ToListAsync(ct);

    public async Task<IReadOnlyList<string>> PendentesAsync(int depoisId, int tamanho, CancellationToken ct)
        => await context.Chamados.AsNoTracking().Where(c => c.Id > depoisId && c.AgenteId == null
            && c.Status != StatusChamado.Resolvido && c.Status != StatusChamado.Fechado)
            .OrderBy(c => c.Id).Take(tamanho).Select(c => c.CodigoPublico).ToListAsync(ct);

    public async Task<IReadOnlyList<int>> EspecialidadesAsync(int usuarioId, CancellationToken ct)
        => await context.Set<UsuarioEspecialidade>().Where(e => e.UsuarioId == usuarioId)
            .OrderBy(e => e.SlaCategoriaId).Select(e => e.SlaCategoriaId).ToListAsync(ct);

    public async Task ConfigurarEspecialidadesAsync(int usuarioId, IReadOnlyCollection<int> categorias, CancellationToken ct)
    {
        await using var tx = await context.Database.BeginTransactionAsync(ct);
        await context.Database.ExecuteSqlRawAsync("SELECT pg_advisory_xact_lock(7403)", ct);
        if (!await context.Usuarios.AnyAsync(u => u.Id == usuarioId && u.Papel == PapelUsuario.Agente, ct))
            throw new ValidationException("Informe um usuário com papel Agente.");
        var ids = categorias.Distinct().ToArray();
        if (await context.SlaCategorias.CountAsync(s => ids.Contains(s.Id), ct) != ids.Length)
            throw new ValidationException("Categoria de SLA inexistente.");
        await context.Set<UsuarioEspecialidade>().Where(e => e.UsuarioId == usuarioId).ExecuteDeleteAsync(ct);
        context.AddRange(ids.Select(id => new UsuarioEspecialidade(usuarioId, id)));
        await context.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
    }
}
