using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using SupportAtos.Application.Abstractions;
using SupportAtos.Application.Ports;
using SupportAtos.Infrastructure.Persistence;
using SupportAtos.Infrastructure.Repositories;
using SupportAtos.Infrastructure.Storage;
using SupportAtos.Infrastructure.Webhooks;

namespace SupportAtos.Infrastructure;

public static class DependencyInjection
{
    public static IServiceCollection AddInfrastructure(this IServiceCollection services, IConfiguration configuration)
    {
        var connectionString = configuration.GetConnectionString("DefaultConnection");
        if (string.IsNullOrWhiteSpace(connectionString))
        {
            throw new InvalidOperationException(
                "A connection string 'DefaultConnection' não está configurada. Defina via user-secrets ou variável de ambiente.");
        }

        services.AddDbContext<SupportAtosDbContext>(options =>
            options.UseNpgsql(connectionString));

        services.AddScoped<IGrupoEmpresaRepository, GrupoEmpresaRepository>();
        services.AddScoped<IUsuarioRepository, UsuarioRepository>();
        services.AddScoped<IFuncionarioAutenticacaoRepository, FuncionarioAutenticacaoRepository>();
        services.AddScoped<IChamadoRepository, ChamadoRepository>();
        services.AddScoped<IDistribuicaoRepository, DistribuicaoRepository>();
        services.AddScoped<IDesatribuicaoRepository, DesatribuicaoRepository>();
        services.AddScoped<IMonitoramentoSlaRepository, MonitoramentoSlaRepository>();
        services.AddScoped<IEntregaAlertaSlaRepository, EntregaAlertaSlaRepository>();
        services.AddScoped<INotificacaoSlaRepository, NotificacaoSlaRepository>();
        services.AddScoped<IInatividadeClienteRepository, InatividadeClienteRepository>();
        services.AddScoped<ISlaCategoriaRepository, SlaCategoriaRepository>();
        services.AddScoped<IConfiguracaoSlaRepository, ConfiguracaoSlaRepository>();
        services.AddScoped<IProvisionamentoAuditRepository, ProvisionamentoAuditRepository>();
        services.AddScoped<IAnexoRepository, AnexoRepository>();
        services.AddScoped<ILogAuditoriaRepository, LogAuditoriaRepository>();
        services.AddSingleton<IArmazenamentoArquivos, ArmazenamentoArquivosLocal>();
        services.AddScoped<IUnitOfWork, UnitOfWork>();
        services.AddScoped<IUniqueConstraintViolationDetector, NpgsqlUniqueViolationDetector>();

        services.Configure<WebhookSettings>(configuration.GetSection(WebhookSettings.SectionName));
        services.AddHttpClient("webhooks");
        services.Configure<DistribuicaoWebhookSettings>(configuration.GetSection("DistribuicaoWebhook"));
        services.AddHttpClient("distribuicao").ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler { AllowAutoRedirect = false });
        services.AddSingleton<INotificadorDistribuicao, NotificadorDistribuicao>();
        services.AddSingleton<IWebhookDispatcher, HttpWebhookDispatcher>();

        services.AddHostedService<DevelopmentDbSeeder>();

        return services;
    }
}
