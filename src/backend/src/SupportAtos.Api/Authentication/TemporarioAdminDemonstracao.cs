using Microsoft.EntityFrameworkCore;
using SupportAtos.Application.Ports;
using SupportAtos.Domain.Entities;
using SupportAtos.Domain.Enums;
using SupportAtos.Infrastructure.Persistence;

namespace SupportAtos.Api.Authentication;

// TEMPORÁRIO: provisiona as quatro contas de demonstração (Admin, Supervisor, Agente e Cliente).
// A credencial é reativada/redefinida se estiver bloqueada ou com outra senha:
// estas contas existem apenas para bootstrap de demonstração.
public sealed class TemporarioAdminDemonstracao(IServiceScopeFactory scopes) : IHostedService
{
    public async Task StartAsync(CancellationToken cancellationToken)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SupportAtosDbContext>();
        var hashSenha = scope.ServiceProvider.GetRequiredService<IHashSenha>();
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        await db.Database.ExecuteSqlRawAsync("SELECT pg_advisory_xact_lock(74102, 0)", cancellationToken);

        // O Cliente exige grupo de empresa; cria-se um grupo de demonstração se não houver.
        const string nomeGrupo = "Empresa Demo";
        var grupo = await db.GrupoEmpresas
            .FirstOrDefaultAsync(g => g.Nome == nomeGrupo, cancellationToken);
        if (grupo is null)
        {
            grupo = GrupoEmpresa.Criar(nomeGrupo);
            grupo.DefinirTipo("matriz");
            db.GrupoEmpresas.Add(grupo);
            await db.SaveChangesAsync(cancellationToken);
        }

        // Categorias de SLA de demonstração: sem elas o modal "Novo chamado" fica sem opções.
        var categoriasDemo = new[]
        {
            ("SAP Business One", "Integração ERP", Prioridade.Alta, 60, 480),
            ("Portal do Cliente", "Acesso", Prioridade.Media, 120, 1440),
            ("Atos Capital", "Financeiro", Prioridade.Baixa, 240, 2880),
        };
        foreach (var (produto, categoria, prioridade, resposta, resolucao) in categoriasDemo)
        {
            if (!await db.SlaCategorias.AnyAsync(
                    s => s.Produto == produto && s.Categoria == categoria, cancellationToken))
            {
                db.SlaCategorias.Add(SlaCategoria.Criar(produto, categoria, prioridade, resposta, resolucao));
            }
        }
        await db.SaveChangesAsync(cancellationToken);

        await GarantirUsuarioAsync("Admin SupportAtos", "admin@gmail.com", null,
            PapelUsuario.Admin, "AdminSupport@2026", cancellationToken);
        await GarantirUsuarioAsync("Supervisor Suporte", "supervisor@atos.com", null,
            PapelUsuario.Supervisor, "SupervisorSupport@2026", cancellationToken);
        await GarantirUsuarioAsync("Agente Suporte", "agente@atos.com", null,
            PapelUsuario.Agente, "AgenteSupport@2026", cancellationToken);
        await GarantirUsuarioAsync("Cliente Demonstração", "cliente@empresademo.com", grupo.Id,
            PapelUsuario.Cliente, "ClienteSupport@2026", cancellationToken);

        if (!await db.Set<AutenticacaoBootstrap>().AnyAsync(cancellationToken))
            db.Add(new AutenticacaoBootstrap());
        await db.SaveChangesAsync(cancellationToken);

        await transaction.CommitAsync(cancellationToken);

        async Task GarantirUsuarioAsync(
            string nome,
            string email,
            int? grupoEmpresaId,
            PapelUsuario papel,
            string senha,
            CancellationToken ct)
        {
            var usuario = await db.Usuarios.Include(u => u.Credencial)
                .FirstOrDefaultAsync(u => u.Email == email, ct);
            if (usuario is null)
            {
                usuario = Usuario.Criar(nome, email, grupoEmpresaId, papel);
                db.Usuarios.Add(usuario);
                await db.SaveChangesAsync(ct);
            }
            else
            {
                // Ajusta grupo antes do papel: Cliente exige grupo de empresa.
                if (grupoEmpresaId.HasValue && usuario.GrupoEmpresaId != grupoEmpresaId)
                    usuario.AlterarGrupoEmpresa(grupoEmpresaId);
                if (usuario.Papel != papel)
                    usuario.AlterarPapel(papel);
            }

            var hash = hashSenha.Hash(senha);
            if (usuario.Credencial is null)
            {
                db.UsuarioCredenciais.Add(UsuarioCredencial.Criar(usuario.Id, hash));
            }
            else if (!usuario.Credencial.Ativo
                     || usuario.Credencial.EstaBloqueado()
                     || !hashSenha.Verifica(senha, usuario.Credencial.SenhaHash))
            {
                usuario.Credencial.AlterarSenha(hash);
                usuario.Credencial.Reativar();
            }

            await db.SaveChangesAsync(ct);
        }
    }

    public Task StopAsync(CancellationToken cancellationToken) => Task.CompletedTask;
}
