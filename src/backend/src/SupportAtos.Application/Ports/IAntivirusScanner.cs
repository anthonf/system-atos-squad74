namespace SupportAtos.Application.Ports;

/// <summary>
/// Gancho de antivírus. A implementação padrão não bloqueia; em produção, substitua por um
/// adaptador que envie o arquivo ao ClamAV (clamd/ICAP) antes de confirmar o upload.
/// </summary>
public interface IAntivirusScanner
{
    Task EscanearAsync(Stream conteudo, CancellationToken cancellationToken = default);
}
