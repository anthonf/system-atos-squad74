namespace SupportAtos.Application.Ports;

public interface IArmazenamentoArquivos
{
    Task SalvarAsync(Stream conteudo, string chave, CancellationToken cancellationToken = default);

    Task<Stream> AbrirLeituraAsync(string chave, CancellationToken cancellationToken = default);

    Task ExcluirAsync(string chave, CancellationToken cancellationToken = default);
}
