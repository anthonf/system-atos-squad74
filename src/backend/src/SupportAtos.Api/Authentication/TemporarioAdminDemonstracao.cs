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

        // 1. Provisionar Admin se inexistente
        if (!await db.Usuarios.AnyAsync(u => u.Papel == PapelUsuario.Admin, cancellationToken))
        {
            const string email = "admin@gmail.com";
            if (!await db.Usuarios.AnyAsync(u => u.Email == email, cancellationToken))
            {
                var usuario = Usuario.Criar("Admin SupportAtos", email, null, PapelUsuario.Admin);
                db.Usuarios.Add(usuario);
                await db.SaveChangesAsync(cancellationToken);
                var hash = hashSenha.Hash("AdminSupport@2026");
                db.UsuarioCredenciais.Add(UsuarioCredencial.Criar(usuario.Id, hash));
                if (!await db.Set<AutenticacaoBootstrap>().AnyAsync(cancellationToken))
                    db.Add(new AutenticacaoBootstrap());
                await db.SaveChangesAsync(cancellationToken);
            }
        }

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

