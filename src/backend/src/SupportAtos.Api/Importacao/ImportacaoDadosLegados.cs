using Microsoft.EntityFrameworkCore;
using SupportAtos.Domain.Entities;
using SupportAtos.Domain.Enums;
using SupportAtos.Infrastructure.Persistence;

namespace SupportAtos.Api.Importacao;

/// <summary>
/// Importa os dados de referência do dump legado "ATOS CAPITAL PostgreSQL.txt"
/// para o schema atual do EF Core, de forma idempotente.
///
/// O arquivo legado começa com DROP TABLE e usa BIGSERIAL/papéis em texto
/// ("Gerente", "cliente"), divergentes do modelo atual (integer identity e
/// PapelUsuario). Aplicá-lo diretamente destruiria o banco em produção.
/// Por isso apenas os registros de grupo_empresa e usuario são migrados,
/// usando chaves naturais (nome/email) — os ids antigos não são preservados.
/// </summary>
public sealed class ImportacaoDadosLegados(
    IServiceScopeFactory scopes,
    ILogger<ImportacaoDadosLegados> logger) : IHostedService
{
    // ("Atos Capital - Matriz", "matriz", null),
    // ("Filial Recife", "filial", "Atos Capital - Matriz"),
    // ("Filial São Paulo", "filial", "Atos Capital - Matriz")
    private static readonly (string Nome, string Tipo, string? Pai)[] Grupos =
    [
        ("Atos Capital - Matriz", "matriz", null),
        ("Filial Recife", "filial", "Atos Capital - Matriz"),
        ("Filial São Paulo", "filial", "Atos Capital - Matriz")
    ];

    // O papel "Gerente" do dump legado é mapeado para Supervisor; "cliente" para Cliente.
    private static readonly (string Nome, string Email, string Grupo, PapelUsuario Papel)[] Usuarios =
    [
        ("Atos", "atos@gmail.com", "Atos Capital - Matriz", PapelUsuario.Supervisor),
        ("Maria Silva", "maria.silva@cliente.com", "Atos Capital - Matriz", PapelUsuario.Cliente),
        ("João Pereira", "joao.pereira@cliente.com", "Filial Recife", PapelUsuario.Cliente),
        ("Ana Costa", "ana.costa@cliente.com", "Filial São Paulo", PapelUsuario.Cliente)
    ];

    public async Task StartAsync(CancellationToken cancellationToken)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SupportAtosDbContext>();

        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        await db.Database.ExecuteSqlRawAsync("SELECT pg_advisory_xact_lock(74103, 0)", cancellationToken);

        var grupoIds = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
        foreach (var (nome, tipo, pai) in Grupos)
        {
            var grupo = await db.GrupoEmpresas
                .FirstOrDefaultAsync(g => g.Nome == nome, cancellationToken);
            if (grupo is not null)
            {
                grupoIds[nome] = grupo.Id;
                continue;
            }

            grupo = GrupoEmpresa.Criar(nome);
            grupo.DefinirTipo(tipo);
            if (pai is not null && grupoIds.TryGetValue(pai, out var paiId))
                grupo.DefinirPai(paiId);

            db.GrupoEmpresas.Add(grupo);
            await db.SaveChangesAsync(cancellationToken);
            grupoIds[nome] = grupo.Id;
        }

        var usuariosInseridos = 0;
        foreach (var (nome, email, grupoNome, papel) in Usuarios)
        {
            var emailNormalizado = email.Trim().ToLowerInvariant();
            if (await db.Usuarios.AnyAsync(u => u.Email == emailNormalizado, cancellationToken))
                continue;

            db.Usuarios.Add(Usuario.Criar(nome, emailNormalizado, grupoIds[grupoNome], papel));
            usuariosInseridos++;
        }

        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);

        logger.LogInformation(
            "Importação do dump legado concluída: {Grupos} grupos de empresa e {Usuarios} usuários inseridos.",
            grupoIds.Count,
            usuariosInseridos);
    }

    public Task StopAsync(CancellationToken cancellationToken) => Task.CompletedTask;
}
