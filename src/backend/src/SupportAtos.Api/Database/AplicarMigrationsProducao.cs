using Microsoft.EntityFrameworkCore;
using SupportAtos.Infrastructure.Persistence;

namespace SupportAtos.Api.Database;

/// <summary>
/// Aplica no banco implantado as migrations EF Core ainda pendentes.
/// O banco de produção é gerenciado pela Render e não roda `dotnet ef database update`
/// no deploy, então o host precisa garantir que o schema esteja atualizado.
/// Em Testing a própria fábrica de testes cria e migra o banco antes de subir o host.
/// </summary>
public sealed class AplicarMigrationsProducao(
    IServiceScopeFactory scopes,
    ILogger<AplicarMigrationsProducao> logger) : IHostedService
{
    public async Task StartAsync(CancellationToken cancellationToken)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SupportAtosDbContext>();

        var pendentes = (await db.Database.GetPendingMigrationsAsync(cancellationToken)).ToArray();
        if (pendentes.Length == 0)
        {
            logger.LogInformation("Banco já está com todas as migrations EF Core aplicadas.");
            return;
        }

        logger.LogInformation(
            "Aplicando {Quantidade} migrations pendentes: {Migrations}",
            pendentes.Length,
            string.Join(", ", pendentes));
        await db.Database.MigrateAsync(cancellationToken);
        logger.LogInformation("Migrations aplicadas com sucesso.");
    }

    public Task StopAsync(CancellationToken cancellationToken) => Task.CompletedTask;
}
