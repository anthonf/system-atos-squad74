using System.Net;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Npgsql;
using SupportAtos.Api.Options;
using SupportAtos.Domain.Entities;
using SupportAtos.Domain.Enums;
using SupportAtos.Infrastructure.Persistence;
using SupportAtos.Infrastructure.Security;

public static class AuthRunner
{
    public static async Task Main(string[] args)
    {
        if (args.Length != 1) throw new InvalidOperationException("Informe apenas a pasta privada da etapa 2.");
        var root = Path.GetFullPath(args[0]);
        var settings = JsonDocument.Parse(await File.ReadAllTextAsync(Path.Combine(root, "settings.json"))).RootElement;
        var key = settings.GetProperty("key").GetString()!;
        var portal = settings.GetProperty("portal").GetString()!;
        var connection = new NpgsqlConnectionStringBuilder
        {
            Host = "127.0.0.1",
            Port = 25432,
            Database = "supportatos_n8n_auth",
            Username = "n8n_auth_test",
            Password = (await File.ReadAllTextAsync(Path.Combine(root, "db.password"))).Trim()
        }.ConnectionString;
        await using var db = new SupportAtosDbContext(new DbContextOptionsBuilder<SupportAtosDbContext>().UseNpgsql(connection).Options);
        await using (var sql = new NpgsqlConnection(connection))
        {
            await sql.OpenAsync();
            await using var cmd = new NpgsqlCommand("SELECT current_database()='supportatos_n8n_auth' AND current_user='n8n_auth_test'", sql);
            if (!Equals(await cmd.ExecuteScalarAsync(), true)) throw new InvalidOperationException("Destino isolado recusado.");
            await using var count = new NpgsqlCommand("SELECT count(*) FROM information_schema.tables WHERE table_schema='public'", sql);
            if (Convert.ToInt64(await count.ExecuteScalarAsync()) == 0) await db.Database.MigrateAsync();
            else if ((await db.Database.GetPendingMigrationsAsync()).Any()) throw new InvalidOperationException("Schema parcial; nao alterar banco existente.");
        }
        DateTime created;
        if (!await db.Usuarios.AnyAsync())
        {
            var group = GrupoEmpresa.Criar("N8N AUTH sintetico");
            var sla = SlaCategoria.Criar("N8N AUTH", "Sintetico", Prioridade.Media, 10, 20);
            db.AddRange(group, sla); await db.SaveChangesAsync();
            var client = Usuario.Criar("Cliente sintetico", "cliente@n8n-auth.invalid", group.Id, PapelUsuario.Cliente);
            var agent = Usuario.Criar("Agente sintetico", "agente@n8n-auth.invalid", group.Id, PapelUsuario.Agente);
            db.AddRange(client, agent); await db.SaveChangesAsync();
            var ticket = Chamado.Criar("SA-N8N-AUTH", client.Id, group.Id, sla, "N8N AUTH", "Sintetico", "Teste isolado de autenticacao");
            ticket.AtribuirAgente(agent.Id, ticket.CriadoEm); db.Add(ticket); await db.SaveChangesAsync();
            created = ticket.CriadoEm;
        }
        else
        {
            if (await db.Usuarios.AnyAsync(u => !u.Email.EndsWith("@n8n-auth.invalid")) || await db.Chamados.CountAsync() != 1)
                throw new InvalidOperationException("Fixtures inesperadas; nao sobrescrever dados.");
            created = await db.Chamados.Select(c => c.CriadoEm).SingleAsync();
        }
        using var store = new X509Store(StoreName.My, StoreLocation.CurrentUser); store.Open(OpenFlags.ReadOnly);
        using var certificate = store.Certificates.Cast<X509Certificate2>()
            .Where(c => c.Subject == "CN=localhost" && c.HasPrivateKey && c.NotAfter > DateTime.Now &&
                c.Extensions.OfType<X509SubjectAlternativeNameExtension>().Any(e => e.EnumerateDnsNames().Contains("host.docker.internal")))
            .OrderByDescending(c => c.NotAfter).First();
        using var rsa = RSA.Create(2048);
        await using var factory = new AuthApi(connection, key, portal, rsa, new AuthClock(created.AddMinutes(8.5)));
        factory.UseKestrel(options => options.ListenLocalhost(27177, listen => listen.UseHttps(certificate)));
        using var clientApi = factory.CreateClient();
        Console.WriteLine("API real isolada: HTTPS localhost:27177; PostgreSQL exclusivo 25432; Testing sem seed/webhook/SMTP.");
        await Task.Delay(Timeout.Infinite);
    }
}

public sealed class AuthClock(DateTime now) : TimeProvider
{
    public override DateTimeOffset GetUtcNow() => new(DateTime.SpecifyKind(now, DateTimeKind.Utc));
}
public sealed class AuthApi(string connection, string key, string portal, RSA rsa, TimeProvider clock) : WebApplicationFactory<global::Program>
{
    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Testing");
        foreach (var (name, value) in new Dictionary<string, string>
        {
            ["ConnectionStrings:DefaultConnection"] = connection,
            ["ApiKeys:Automacao:PrimaryHash"] = ApiKeyHasher.Hash(key),
            ["ApiKeys:Automacao:SecondaryHash"] = "",
            ["ApiKeys:Portal:PrimaryHash"] = ApiKeyHasher.Hash(portal),
            ["ApiKeys:Portal:SecondaryHash"] = "",
            ["Auth:Issuer"] = "n8n-auth-test",
            ["Auth:Audience"] = "n8n-auth-test",
            ["Auth:PrivateKeyPem"] = rsa.ExportPkcs8PrivateKeyPem(),
            ["Sso:Issuer"] = "n8n-auth-test",
            ["Sso:Audience"] = "n8n-auth-test",
            ["Sso:PublicKeyPem"] = rsa.ExportSubjectPublicKeyInfoPem(),
            ["Sso:JwksUrl"] = "",
            ["Webhooks:PortalUrl"] = "",
            ["Webhooks:ApiKey"] = ""
        }) builder.UseSetting(name, value);
        builder.ConfigureLogging(log => log.ClearProviders());
        builder.ConfigureServices(services => { services.RemoveAll<TimeProvider>(); services.AddSingleton(clock); });
    }
}
