using Microsoft.EntityFrameworkCore;
using SupportAtos.Application.Ports;
using SupportAtos.Domain.Entities;
using SupportAtos.Domain.Enums;
using SupportAtos.Infrastructure.Persistence;

namespace SupportAtos.Api.Authentication;

// TEMPORÁRIO: remover este arquivo e seu registro em Program.cs após a demonstração.
public sealed class TemporarioAdminDemonstracao(IServiceScopeFactory scopes) : IHostedService
{
    public async Task StartAsync(CancellationToken cancellationToken)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SupportAtosDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        await db.Database.ExecuteSqlRawAsync("SELECT pg_advisory_xact_lock(74102, 0)", cancellationToken);

        if (!await db.Usuarios.AnyAsync(u => u.Papel == PapelUsuario.Admin, cancellationToken))
        {
            const string email = "admin@gmail.com";
            if (await db.Usuarios.AnyAsync(u => u.Email == email, cancellationToken))
                throw new InvalidOperationException("Não foi possível provisionar o Admin de demonstração: e-mail já cadastrado.");

            var usuario = Usuario.Criar("Admin SupportAtos", email, null, PapelUsuario.Admin);
            db.Usuarios.Add(usuario);
            await db.SaveChangesAsync(cancellationToken);
            var hash = scope.ServiceProvider.GetRequiredService<IHashSenha>().Hash("AdminSupport@2026");
            db.UsuarioCredenciais.Add(UsuarioCredencial.Criar(usuario.Id, hash));
            if (!await db.Set<AutenticacaoBootstrap>().AnyAsync(cancellationToken))
                db.Add(new AutenticacaoBootstrap());
            await db.SaveChangesAsync(cancellationToken);
        }

        await transaction.CommitAsync(cancellationToken);
    }

    public Task StopAsync(CancellationToken cancellationToken) => Task.CompletedTask;
}
