using System.IO;
using Microsoft.Extensions.Options;
using SupportAtos.Application.Options;
using SupportAtos.Application.Ports;

namespace SupportAtos.Infrastructure.Storage;

/// <summary>Armazenamento de anexos no sistema de arquivos local (desenvolvimento / teste).</summary>
public class ArmazenamentoArquivosLocal : IArmazenamentoArquivos
{
    private readonly string _raiz;

    public ArmazenamentoArquivosLocal(IOptions<AnexosSettings> options)
    {
        var diretorio = options.Value?.DiretorioRaiz;
        if (string.IsNullOrWhiteSpace(diretorio))
        {
            // Desenvolvimento e testes: a validação de AnexosSettings permite diretório vazio
            // nesses ambientes; usa um local temporário como padrão.
            diretorio = Path.Combine(Path.GetTempPath(), "supportatos-anexos");
        }

        _raiz = diretorio;
        Directory.CreateDirectory(_raiz);
    }

    public async Task SalvarAsync(Stream conteudo, string chave, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(conteudo);
        var caminho = ResolverCaminho(chave);
        var diretorio = Path.GetDirectoryName(caminho);
        if (!string.IsNullOrEmpty(diretorio))
        {
            Directory.CreateDirectory(diretorio);
        }

        var arquivoCriado = false;
        try
        {
            // Nunca sobrescreve um arquivo existente: a chave é gerada pelo servidor.
            await using (var saida = new FileStream(
                caminho, FileMode.CreateNew, FileAccess.Write, FileShare.None,
                bufferSize: 81920, useAsync: true))
            {
                arquivoCriado = true;
                await conteudo.CopyToAsync(saida, cancellationToken);
                await saida.FlushAsync(cancellationToken);
            }
        }
        catch
        {
            // Somente elimina um arquivo que esta chamada efetivamente criou.
            // Se a gravação for interrompida, evita deixar conteúdo parcial.
            if (arquivoCriado)
            {
                try
                {
                    File.Delete(caminho);
                }
                catch (IOException)
                {
                    // Preserva a exceção original; uma limpeza posterior pode ser necessária.
                }
                catch (UnauthorizedAccessException)
                {
                    // Preserva a exceção original; uma limpeza posterior pode ser necessária.
                }
            }

            throw;
        }
    }

    public Task<Stream> AbrirLeituraAsync(string chave, CancellationToken cancellationToken = default)
    {
        var caminho = ResolverCaminho(chave);
        if (!File.Exists(caminho))
        {
            throw new FileNotFoundException($"Arquivo não encontrado: {chave}", caminho);
        }

        return Task.FromResult<Stream>(File.OpenRead(caminho));
    }

    public Task ExcluirAsync(string chave, CancellationToken cancellationToken = default)
    {
        var caminho = ResolverCaminho(chave);
        if (File.Exists(caminho))
        {
            File.Delete(caminho);
        }

        return Task.CompletedTask;
    }

    private string ResolverCaminho(string chave)
    {
        ValidarChave(chave);
        return Path.Combine(_raiz, chave.Replace('/', Path.DirectorySeparatorChar).Replace('\\', Path.DirectorySeparatorChar));
    }

    private static void ValidarChave(string chave)
    {
        if (string.IsNullOrWhiteSpace(chave))
        {
            throw new ArgumentException("A chave do arquivo é obrigatória.", nameof(chave));
        }

        if (Path.IsPathRooted(chave))
        {
            throw new InvalidOperationException("A chave do arquivo não pode ser um caminho absoluto.");
        }

        foreach (var parte in chave.Replace('\\', '/').Split('/'))
        {
            if (parte == ".." || parte == ".")
            {
                throw new InvalidOperationException("A chave do arquivo não pode conter navegação de diretório.");
            }
        }
    }
}
