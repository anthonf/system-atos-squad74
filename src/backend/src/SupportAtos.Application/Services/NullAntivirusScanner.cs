namespace SupportAtos.Application.Services;

using SupportAtos.Application.Ports;

/// <summary>Implementação padrão sem verificação; substitua por um adaptador ClamAV em produção.</summary>
public class NullAntivirusScanner : IAntivirusScanner
{
    public Task EscanearAsync(Stream conteudo, CancellationToken cancellationToken = default)
        => Task.CompletedTask;
}
