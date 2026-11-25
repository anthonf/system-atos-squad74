using System.Net;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Npgsql;
using SupportAtos.Api.Options;
using SupportAtos.Domain.Entities;
using SupportAtos.Domain.Enums;
using SupportAtos.Infrastructure.Persistence;
using SupportAtos.Infrastructure.Security;

// Executavel de homologacao separado: nao adiciona rotas/configuracao ao produto.
public static class HomologacaoRunner
{
    public static async Task Main(string[] args)
    {
        if (args.Length != 2 || args[0] != "--isolated-approved") throw new InvalidOperationException("Exige autorizacao explicita e pasta privada.");
        var root = Path.GetFullPath(args[1]);
        var connection = new NpgsqlConnectionStringBuilder {
            Host = "127.0.0.1", Port = 15432, Database = "supportatos_rf09_hml", Username = "rf09_hml",
            Password = (await File.ReadAllTextAsync(Path.Combine(root, "pg.password"))).Trim(), IncludeErrorDetail = false
        }.ConnectionString;
        SupportAtosDbContext Db() => new(new DbContextOptionsBuilder<SupportAtosDbContext>().UseNpgsql(connection).Options);
        await using (var c = new NpgsqlConnection(connection))
        {
            await c.OpenAsync();
            await using var command = new NpgsqlCommand("SELECT current_database() = 'supportatos_rf09_hml' AND current_user = 'rf09_hml' AND inet_server_port() = 5432", c);
            if (!Equals(await command.ExecuteScalarAsync(), true)) throw new InvalidOperationException("Destino recusado.");
        }
        await using (var db = Db())
        {
            var migrations = db.Database.GetMigrations().ToArray();
            // Contagem dinamica: o harness nao fixa um numero de migrations; valida que o
            // schema corresponde exatamente ao conjunto esperado pelo codigo atual (qualquer
            // migration nova do produto e aceita, mas schema parcial continua sendo recusado).
            var expected = migrations.Length;
            if (expected == 0) throw new InvalidOperationException("Nenhuma migration esperada pelo codigo atual.");
            var applied = (await db.Database.GetAppliedMigrationsAsync()).ToArray();
            if (applied.Length != 0 && applied.Length != expected) throw new InvalidOperationException("Schema parcial: requer revisao manual.");
            if (applied.Length == 0)
            {
                await using var check = new NpgsqlConnection(connection); await check.OpenAsync();
                await using var tables = new NpgsqlCommand("SELECT count(*) FROM information_schema.tables WHERE table_schema='public'", check);
                if (Convert.ToInt64(await tables.ExecuteScalarAsync()) != 0) throw new InvalidOperationException("Banco nao vazio.");
                await db.Database.MigrateAsync();
            }
            if ((await db.Database.GetAppliedMigrationsAsync()).Count() != expected) throw new InvalidOperationException("Migration incompleta.");
            Console.WriteLine($"DESTINO VALIDADO: 127.0.0.1:15432/supportatos_rf09_hml; {expected} migrations aplicadas.");
        }
        var shared = Path.Combine(root, "shared"); Directory.CreateDirectory(shared);
        using var rsa = RSA.Create(2048);
        var certRequest = new CertificateRequest("CN=localhost", rsa, HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1);
        var san = new SubjectAlternativeNameBuilder(); san.AddDnsName("localhost"); san.AddDnsName("host.docker.internal"); san.AddIpAddress(IPAddress.Loopback);
        certRequest.CertificateExtensions.Add(san.Build());
        certRequest.CertificateExtensions.Add(new X509BasicConstraintsExtension(true, false, 0, true));
        certRequest.CertificateExtensions.Add(new X509KeyUsageExtension(X509KeyUsageFlags.DigitalSignature | X509KeyUsageFlags.KeyCertSign | X509KeyUsageFlags.KeyEncipherment, true));
        using var generatedCertificate = certRequest.CreateSelfSigned(DateTimeOffset.UtcNow.AddDays(-1), DateTimeOffset.UtcNow.AddDays(2));
        // Schannel exige importacao PKCS12 para disponibilizar a chave privada ao servidor TLS.
        using var certificate = X509CertificateLoader.LoadPkcs12(generatedCertificate.Export(X509ContentType.Pkcs12), null);
        await File.WriteAllTextAsync(Path.Combine(shared, "ca.pem"), certificate.ExportCertificatePem());
        await File.WriteAllTextAsync(Path.Combine(root, "tls.key"), rsa.ExportPkcs8PrivateKeyPem());
        var key = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
        var controlKey = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
        var password = "Hml!" + Convert.ToHexString(RandomNumberGenerator.GetBytes(16));
        var clock = new HmlClock();
        var users = new Dictionary<string, int>();
        DateTime start;
        await using (var db = Db())
        {
            if (await db.Usuarios.AnyAsync())
            {
                var previous = JsonDocument.Parse(await File.ReadAllTextAsync(Path.Combine(root, "client.json"))).RootElement;
                password = previous.GetProperty("password").GetString()!;
                users = await db.Usuarios.ToDictionaryAsync(u => u.Papel.ToString(), u => u.Id);
                if (await db.Usuarios.AnyAsync(u => !u.Email.EndsWith("@rf09.invalid"))) throw new InvalidOperationException("Dados nao sinteticos: recusado.");
                start = previous.GetProperty("start").GetDateTime();
            }
            else
            {
            var group = GrupoEmpresa.Criar("RF09 HML sintetico");
            var near = SlaCategoria.Criar("RF09", "Proximo", Prioridade.Media, 10, 20);
            var late = SlaCategoria.Criar("RF09", "Estourado", Prioridade.Media, 5, 10);
            db.AddRange(group, near, late); await db.SaveChangesAsync();
            foreach (var role in Enum.GetValues<PapelUsuario>())
            {
                var u = Usuario.Criar("RF09 " + role, role.ToString().ToLowerInvariant() + "@rf09.invalid", group.Id, role);
                db.Add(u); await db.SaveChangesAsync(); users[role.ToString()] = u.Id;
                if (role != PapelUsuario.Cliente) db.Add(UsuarioCredencial.Criar(u.Id, new Argon2idHashSenha().Hash(password)));
            }
            foreach (var (sla, code) in new[] { (near, "SA-HML-PROXIMO"), (late, "SA-HML-ESTOURADO") })
            {
                var ticket = Chamado.Criar(code, users["Cliente"], group.Id, sla, "RF09", sla.Categoria, "HML sintetico", "DADO_INTERNO_NAO_ENVIAR");
                ticket.AtribuirAgente(users["Agente"], ticket.CriadoEm);
                ticket.AdicionarInteracao(users["Agente"], TipoInteracao.NotaInterna, "DADO_INTERNO_NAO_ENVIAR", ticket.CriadoEm, false);
                db.Add(ticket);
            }
            await db.SaveChangesAsync();
            start = await db.Chamados.MaxAsync(c => c.CriadoEm);
            }
        }
        clock.Now = start.AddMinutes(8.5);
        await File.WriteAllTextAsync(Path.Combine(shared, "automation.json"), JsonSerializer.Serialize(new { key }));
        await File.WriteAllTextAsync(Path.Combine(root, "client.json"), JsonSerializer.Serialize(new { key, controlKey, password, users, start }));
        await using var factory = new HmlApi(connection, rsa, key, clock);
        factory.UseKestrel(options => options.ListenLocalhost(17177, listen => listen.UseHttps(certificate)));
        using var client = factory.CreateClient();
        var controlBuilder = WebApplication.CreateBuilder(); controlBuilder.Logging.ClearProviders();
        controlBuilder.WebHost.UseUrls("http://127.0.0.1:17179");
        await using var control = controlBuilder.Build();
        control.Use(async (ctx, next) => {
            if (ctx.Request.Headers["X-Hml-Control"] != controlKey) { ctx.Response.StatusCode = 401; return; }
            await next();
        });
        control.MapGet("/state", async () => {
            await using var db = Db();
            return Results.Json(new {
                now = clock.Now, alerts = await db.AlertasSla.OrderBy(a => a.ChamadoId).Select(a => new { a.Id, a.ChamadoId, a.Dimensao, a.Nivel }).ToArrayAsync(),
                deliveries = await db.EntregasAlertaSla.Select(e => new { e.Id, e.AlertaSlaId, e.DestinatarioId, e.Canal, e.Status, e.Tentativas, e.LidaEm }).ToArrayAsync()
            }, new JsonSerializerOptions(JsonSerializerDefaults.Web) { Converters = { new System.Text.Json.Serialization.JsonStringEnumConverter() } });
        });
        control.MapPost("/clock/{seconds:int}", (int seconds) => { if (seconds < 0 || seconds > 86400) return Results.BadRequest(); clock.Now = start.AddSeconds(seconds); return Results.Ok(); });
        control.MapPost("/email/{mode}", async (string mode) => {
            if (mode is not ("reject" or "capture")) return Results.BadRequest();
            await using var db = Db(); var u = await db.Usuarios.SingleAsync(u => u.Id == users["Agente"]);
            u.AlterarEmail(mode == "reject" ? "agente@bloqueado.invalid" : "agente@rf09.invalid"); await db.SaveChangesAsync(); return Results.Ok();
        });
        control.MapPost("/fixture/{kind}", async (string kind) => {
            if (kind is not ("retry" or "obsolete")) return Results.BadRequest();
            await using var db = Db(); var sla = await db.SlaCategorias.FirstAsync(); var group = await db.GrupoEmpresas.SingleAsync();
            var ticket = Chamado.Criar("SA-HML-" + kind.ToUpperInvariant(), users["Cliente"], group.Id, sla, "RF09", sla.Categoria, "HML sintetico");
            ticket.AtribuirAgente(users["Agente"], ticket.CriadoEm); db.Add(ticket); await db.SaveChangesAsync(); return Results.Ok();
        });
        control.MapPost("/resolve-obsolete", async () => {
            await using var db = Db(); var ticket = await db.Chamados.Include(c => c.LogsAuditoria).SingleAsync(c => c.CodigoPublico == "SA-HML-OBSOLETE");
            ticket.MudarStatus(StatusChamado.Resolvido, clock.Now, users["Agente"]); await db.SaveChangesAsync(); return Results.Ok();
        });
        await control.StartAsync();
        Console.WriteLine("HML PRONTA: API TLS localhost:17177; controle exclusivo loopback:17179; Testing sem seeder/webhook. Ctrl+C encerra.");
        await control.WaitForShutdownAsync();
    }
}
public sealed class HmlClock : TimeProvider
{
    public DateTime Now { get; set; }
    public override DateTimeOffset GetUtcNow() => new(DateTime.SpecifyKind(Now, DateTimeKind.Utc));
}
public sealed class HmlApi(string connection, RSA rsa, string key, HmlClock clock) : WebApplicationFactory<global::Program>
{
    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Testing");
        foreach (var (name, value) in new Dictionary<string, string> {
            ["ConnectionStrings:DefaultConnection"] = connection,
            ["ApiKeys:Automacao:PrimaryHash"] = ApiKeyHasher.Hash(key), ["ApiKeys:Automacao:SecondaryHash"] = "",
            ["ApiKeys:Portal:PrimaryHash"] = "", ["ApiKeys:Portal:SecondaryHash"] = "",
            ["Sso:Issuer"] = "rf09-hml", ["Sso:Audience"] = "rf09-hml", ["Sso:PublicKeyPem"] = rsa.ExportSubjectPublicKeyInfoPem(), ["Sso:JwksUrl"] = "",
            ["Auth:Issuer"] = "rf09-hml", ["Auth:Audience"] = "rf09-hml", ["Auth:PrivateKeyPem"] = rsa.ExportPkcs8PrivateKeyPem(),
            ["Auth:RefreshTokenCookieSecure"] = "true", ["Webhooks:PortalUrl"] = "", ["Webhooks:ApiKey"] = "",
            ["Cors:AllowedOrigins:0"] = "https://localhost:15173"
        }) builder.UseSetting(name, value);
        builder.ConfigureLogging(log => log.ClearProviders());
        builder.ConfigureServices(services => { services.RemoveAll<TimeProvider>(); services.AddSingleton<TimeProvider>(clock); });
    }
}
