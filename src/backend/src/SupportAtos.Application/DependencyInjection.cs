using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using SupportAtos.Application.Ports;
using SupportAtos.Application.Services;
using SupportAtos.Application.UseCases;

namespace SupportAtos.Application;

public static class DependencyInjection
{
    public static IServiceCollection AddApplication(this IServiceCollection services)
    {
        services.TryAddSingleton<TimeProvider>(TimeProvider.System);
        services.AddScoped<MonitoramentoSlaService>();
        services.AddScoped<ControleEntregasSlaService>();
        services.AddScoped<NotificacoesSlaService>();
        services.AddScoped<InatividadeClienteService>();
        services.AddScoped<IUserProvisioningService, UserProvisioningService>();
        services.AddScoped<CriarChamadoUseCase>();
        services.AddScoped<AbrirChamadoPortalUseCase>();
        services.AddScoped<ConsultarChamadoUseCase>();
        services.AddScoped<ListarChamadosUseCase>();
        services.AddScoped<ResponderChamadoUseCase>();
        services.AddScoped<MudarStatusChamadoUseCase>();
        services.AddScoped<AtribuirAgenteUseCase>();
        services.AddScoped<DistribuicaoService>();
        services.AddScoped<DesatribuicaoService>();
        services.AddScoped<ListarSlaCategoriasUseCase>();
        services.AddScoped<ConfigurarSlaUseCase>();
        services.AddScoped<ListarAgentesUseCase>();
        services.AddScoped<CadastrarUsuarioUseCase>();
        services.AddScoped<FuncionarioAutenticacaoService>();
        services.AddScoped<ConsultarUsuarioUseCase>();
        services.AddScoped<ListarUsuariosPorGrupoUseCase>();
        services.AddScoped<ListarFuncionariosUseCase>();
        services.AddScoped<AdicionarAnexosUseCase>();
        services.AddScoped<BaixarAnexoUseCase>();
        services.AddScoped<IAntivirusScanner, NullAntivirusScanner>();

        return services;
    }
}
