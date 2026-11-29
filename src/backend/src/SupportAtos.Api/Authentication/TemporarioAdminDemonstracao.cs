using Microsoft.EntityFrameworkCore;
using SupportAtos.Application.Ports;
using SupportAtos.Domain.Entities;
using SupportAtos.Domain.Enums;
using SupportAtos.Infrastructure.Persistence;

namespace SupportAtos.Api.Authentication;

// TEMPORÁRIO: provisiona contas de demonstração (Admin e Agente) se inexistentes.
public sealed class TemporarioAdminDemonstracao(IServiceScopeFactory scopes) : IHostedService
{
    public async Task StartAsync(CancellationToken cancellationToken)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SupportAtosDbContext>();
        var hashSenha = scope.ServiceProvider.GetRequiredService<IHashSenha>();
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        await db.Database.ExecuteSqlRawAsync("SELECT pg_advisory_xact_lock(74102, 0)", cancellationToken);

        // 1. Garantir o Admin de demonstração, mesmo quando já existe outro Admin no banco.
        //    A credencial é reativada/redefinida se estiver bloqueada ou com outra senha:
        //    esta conta existe apenas para bootstrap de demonstração.
        const string emailAdmin = "admin@gmail.com";
        const string senhaAdmin = "AdminSupport@2026";
        var admin = await db.Usuarios.Include(u => u.Credencial)
            .FirstOrDefaultAsync(u => u.Email == emailAdmin, cancellationToken);
        if (admin is null)
        {
            admin = Usuario.Criar("Admin SupportAtos", emailAdmin, null, PapelUsuario.Admin);
            db.Usuarios.Add(admin);
            await db.SaveChangesAsync(cancellationToken);
        }
        else if (admin.Papel != PapelUsuario.Admin)
        {
            admin.AlterarPapel(PapelUsuario.Admin);
        }

        var hashAdmin = hashSenha.Hash(senhaAdmin);
        if (admin.Credencial is null)
        {
            db.UsuarioCredenciais.Add(UsuarioCredencial.Criar(admin.Id, hashAdmin));
        }
        else if (!admin.Credencial.Ativo
                 || admin.Credencial.EstaBloqueado()
                 || !hashSenha.Verifica(senhaAdmin, admin.Credencial.SenhaHash))
        {
            admin.Credencial.AlterarSenha(hashAdmin);
            admin.Credencial.Reativar();
        }

        if (!await db.Set<AutenticacaoBootstrap>().AnyAsync(cancellationToken))
            db.Add(new AutenticacaoBootstrap());
        await db.SaveChangesAsync(cancellationToken);

        // 2. Provisionar Usuário Normal (Agente) se inexistente
        const string emailAgente = "agente@atos.com";
        if (!await db.Usuarios.AnyAsync(u => u.Email == emailAgente, cancellationToken))
        {
            var agente = Usuario.Criar("Agente Suporte", emailAgente, null, PapelUsuario.Agente);
            db.Usuarios.Add(agente);
            await db.SaveChangesAsync(cancellationToken);
            var hashAgente = hashSenha.Hash("AgenteSupport@2026");
            db.UsuarioCredenciais.Add(UsuarioCredencial.Criar(agente.Id, hashAgente));
            await db.SaveChangesAsync(cancellationToken);
        }

        await transaction.CommitAsync(cancellationToken);
    }

    public Task StopAsync(CancellationToken cancellationToken) => Task.CompletedTask;
}

