using System.Diagnostics;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using SupportAtos.Application.Options;
using SupportAtos.Domain.Entities;
using SupportAtos.Domain.Enums;
using SupportAtos.Infrastructure.Persistence;
using SupportAtos.Qa.Tests;

public static class InatividadeRunner
{
    public static async Task Main(string[] args)
    {
        if (args.Length != 2) throw new InvalidOperationException("Informe pasta privada da etapa 2 e raiz do checkout.");
        var privateRoot = Path.GetFullPath(args[0]);
        var repo = Path.GetFullPath(args[1]);
        var settings = JsonDocument.Parse(await File.ReadAllTextAsync(Path.Combine(privateRoot, "settings.json"))).RootElement;
        var key = settings.GetProperty("key").GetString()!;
        var portal = settings.GetProperty("portal").GetString()!;
        var postgres = new QaPostgres();
        await postgres.InitializeAsync();
        try
        {
            if (postgres.InitializationError is not null) throw new InvalidOperationException(postgres.InitializationError);
            var database = await postgres.CreateDatabase();
            var connection = postgres.Connection(database);
            SupportAtosDbContext Db() => new(new DbContextOptionsBuilder<SupportAtosDbContext>().UseNpgsql(connection).Options);
            var entry = new DateTime(DateTime.UtcNow.Ticks / 10 * 10, DateTimeKind.Utc);
            await using (var db = Db())
            {
                await db.Database.MigrateAsync();
                var group = GrupoEmpresa.Criar("Inatividade n8n sintetico");
                var sla = SlaCategoria.Criar("N8N", "Inatividade", Prioridade.Media, 10, 20);
                db.AddRange(group, sla); await db.SaveChangesAsync();
                var customer = Usuario.Criar("Cliente sintetico", "cliente@supportatos.invalid", group.Id, PapelUsuario.Cliente);
                var agent = Usuario.Criar("Agente sintetico", "agente@supportatos.invalid", group.Id, PapelUsuario.Agente);
                db.AddRange(customer, agent); await db.SaveChangesAsync();
                foreach (var code in new[] { "SA-INAT-RESPONDEU", "SA-INAT-VENCIDO", "SA-INAT-71H", "SA-INAT-ATIVO" })
                {
                    var ticket = Chamado.Criar(code, customer.Id, group.Id, sla, "N8N", "Inatividade", "Fixture sintetica");
                    ticket.AtribuirAgente(agent.Id, entry);
                    if (code != "SA-INAT-ATIVO") ticket.MudarStatus(StatusChamado.AguardandoCliente, code == "SA-INAT-71H" ? entry.AddHours(2) : entry, agent.Id);
                    if (code == "SA-INAT-RESPONDEU") ticket.AdicionarInteracao(customer.Id, TipoInteracao.Publica, "Resposta sintetica", entry.AddMinutes(1), false);
                    db.Add(ticket); await db.SaveChangesAsync();
                }
            }
            using var store = new X509Store(StoreName.My, StoreLocation.CurrentUser); store.Open(OpenFlags.ReadOnly);
            using var certificate = store.Certificates.Cast<X509Certificate2>().Where(c => c.Subject == "CN=localhost" && c.HasPrivateKey && c.NotAfter > DateTime.Now &&
                c.Extensions.OfType<X509SubjectAlternativeNameExtension>().Any(e => e.EnumerateDnsNames().Contains("host.docker.internal"))).OrderByDescending(c => c.NotAfter).First();
            using var rsa = RSA.Create(2048);
            var clock = new AuthClock(entry.AddHours(73));
            await using var disabledParent = new AuthApi(connection, key, portal, rsa, clock);
            await using var disabled = disabledParent.WithWebHostBuilder(b => b.UseSetting("InatividadeCliente:Habilitada", "false"));
            disabled.UseKestrel(o => o.ListenLocalhost(37177, l => l.UseHttps(certificate)));
            using var disabledClient = disabled.CreateClient();
            await using var enabledParent = new AuthApi(connection, key, portal, rsa, clock);
            await using var enabled = enabledParent.WithWebHostBuilder(b => b.UseSetting("InatividadeCliente:Habilitada", "true"));
            enabled.UseKestrel(o => o.ListenLocalhost(37178, l => l.UseHttps(certificate)));
            using var enabledClient = enabled.CreateClient();
            var policy = enabled.Services.GetRequiredService<IOptions<InatividadeClienteOptions>>().Value;
            if (!policy.Habilitada || policy.PrazoMinutos != 4320 || policy.Acao != "Fechar") throw new InvalidOperationException("Politica padrao de 72h nao preservada.");
            Console.WriteLine("API real em Testing; PostgreSQL novo em tmpfs; HTTPS 37177 desabilitada / 37178 habilitada somente nas fixtures; prazo 72h.");
            var script = "/tmp/inatividade-engine-" + Guid.NewGuid().ToString("N") + ".mjs";
            var workflow = script + ".json";
            try
            {
                await Docker(["cp", Path.Combine(repo, "integrations/n8n/inatividade/engine-test.mjs"), "supportatos-n8n-n8n-1:" + script]);
                await Docker(["cp", Path.Combine(repo, "integrations/n8n/workflows/inatividade/supportatos-inatividade-cliente.workflow.json"), "supportatos-n8n-n8n-1:" + workflow]);
                await Docker(["exec", "-i", "--user", "node", "supportatos-n8n-n8n-1", "node", script, workflow], JsonSerializer.Serialize(new { portal }));
            }
            finally { await Docker(["exec", "--user", "root", "supportatos-n8n-n8n-1", "rm", "-f", script, workflow]); }
            await using (var db = Db())
            {
                var tickets = await db.Chamados.AsNoTracking().ToDictionaryAsync(c => c.CodigoPublico, c => c.Status);
                if (tickets["SA-INAT-VENCIDO"] != StatusChamado.Fechado || tickets.Count(t => t.Value == StatusChamado.Fechado) != 1 ||
                    tickets["SA-INAT-RESPONDEU"] != StatusChamado.AguardandoCliente || tickets["SA-INAT-71H"] != StatusChamado.AguardandoCliente ||
                    await db.LogsAuditoria.CountAsync(l => l.Acao == "AutomacaoInatividadeCliente") != 1)
                    throw new InvalidOperationException("Estado/auditoria das fixtures divergente.");
            }
            Console.WriteLine("VALIDADO: somente a fixture vencida fechada; resposta do cliente, prazo menor que 72h e outro status preservados; auditoria unica.");
        }
        finally { await postgres.DisposeAsync(); }
        Console.WriteLine("PostgreSQL sintetico descartado; nenhum banco existente acessado.");
    }
    private static async Task Docker(string[] args, string? input = null)
    {
        var info = new ProcessStartInfo("docker") { RedirectStandardInput = true, RedirectStandardOutput = true, RedirectStandardError = true, UseShellExecute = false, CreateNoWindow = true };
        foreach (var arg in args) info.ArgumentList.Add(arg);
        using var process = Process.Start(info) ?? throw new InvalidOperationException("Docker nao iniciou.");
        var stdout = process.StandardOutput.ReadToEndAsync(); var stderr = process.StandardError.ReadToEndAsync();
        if (input is not null) await process.StandardInput.WriteAsync(input);
        process.StandardInput.Close();
        using var timeout = new CancellationTokenSource(TimeSpan.FromMinutes(5));
        try { await process.WaitForExitAsync(timeout.Token); } catch (OperationCanceledException) { process.Kill(true); throw new TimeoutException("Teste Docker excedeu o limite."); }
        var output = await stdout; await stderr;
        if (process.ExitCode != 0) throw new InvalidOperationException("Teste Docker falhou; detalhes suprimidos para proteger credenciais. " + output);
        Console.Write(output);
    }
}
