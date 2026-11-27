using Microsoft.Extensions.Hosting;

namespace SupportAtos.Application.Options;

public class AnexosSettings
{
    public const string SectionName = "Anexos";

    public long MaxTamanhoArquivoBytes { get; set; } = 10 * 1024 * 1024;

    public int MaxArquivosPorEnvio { get; set; } = 5;

    public long MaxTamanhoTotalPorEnvioBytes { get; set; } = 25 * 1024 * 1024;

    public int MaxAnexosPorChamado { get; set; } = 20;

    public long MaxTamanhoTotalPorChamadoBytes { get; set; } = 50 * 1024 * 1024;

    public string DiretorioRaiz { get; set; } = string.Empty;

    public List<string> ExtensoesPermitidas { get; set; } =
    [
        ".png", ".jpg", ".jpeg", ".gif", ".webp", ".pdf", ".txt", ".log", ".csv",
        ".docx", ".xlsx", ".pptx"
    ];
}

public static class AnexosSettingsValidator
{
    public static void Validar(AnexosSettings settings, IHostEnvironment environment)
    {
        if (settings.MaxTamanhoArquivoBytes <= 0)
        {
            throw new InvalidOperationException("Anexos:MaxTamanhoArquivoBytes deve ser maior que zero.");
        }

        if (settings.MaxArquivosPorEnvio is <= 0 or > 100)
        {
            throw new InvalidOperationException("Anexos:MaxArquivosPorEnvio deve estar entre 1 e 100.");
        }

        if (settings.MaxTamanhoTotalPorEnvioBytes < settings.MaxTamanhoArquivoBytes)
        {
            throw new InvalidOperationException(
                "Anexos:MaxTamanhoTotalPorEnvioBytes não pode ser menor que MaxTamanhoArquivoBytes.");
        }

        if (settings.MaxAnexosPorChamado < settings.MaxArquivosPorEnvio)
        {
            throw new InvalidOperationException(
                "Anexos:MaxAnexosPorChamado não pode ser menor que MaxArquivosPorEnvio.");
        }

        if (settings.MaxTamanhoTotalPorChamadoBytes < settings.MaxTamanhoTotalPorEnvioBytes)
        {
            throw new InvalidOperationException(
                "Anexos:MaxTamanhoTotalPorChamadoBytes não pode ser menor que MaxTamanhoTotalPorEnvioBytes.");
        }

        if (settings.ExtensoesPermitidas is null || settings.ExtensoesPermitidas.Count == 0
            || settings.ExtensoesPermitidas.Any(e => string.IsNullOrWhiteSpace(e) || !e.StartsWith('.')))
        {
            throw new InvalidOperationException("Anexos:ExtensoesPermitidas deve conter extensões iniciadas por '.'.");
        }

        if (!environment.IsDevelopment() && !environment.IsEnvironment("Testing")
            && string.IsNullOrWhiteSpace(settings.DiretorioRaiz))
        {
            throw new InvalidOperationException(
                "Anexos:DiretorioRaiz é obrigatório fora de Development/Testing.");
        }
    }
}
