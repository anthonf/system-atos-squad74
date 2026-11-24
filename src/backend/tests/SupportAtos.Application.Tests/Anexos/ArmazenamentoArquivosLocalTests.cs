using OptionsFactory = Microsoft.Extensions.Options.Options;
using SupportAtos.Application.Options;
using SupportAtos.Infrastructure.Storage;

namespace SupportAtos.Application.Tests.Anexos;

public class ArmazenamentoArquivosLocalTests : IDisposable
{
    private readonly string _raiz = Path.Combine(Path.GetTempPath(), $"supportatos-storage-{Guid.NewGuid():N}");

    public void Dispose()
    {
        if (Directory.Exists(_raiz))
        {
            Directory.Delete(_raiz, recursive: true);
        }
    }

    private ArmazenamentoArquivosLocal Criar() => new(OptionsFactory.Create(new AnexosSettings { DiretorioRaiz = _raiz }));

    [Fact]
    public async Task SalvarELer_DeveUsarChaveGeradaPeloServidor()
    {
        var armazenamento = Criar();
        var bytes = new byte[] { 1, 2, 3, 4 };
        await armazenamento.SalvarAsync(new MemoryStream(bytes), "2026/01/chave");

        await using var leitura = await armazenamento.AbrirLeituraAsync("2026/01/chave");
        using var copia = new MemoryStream();
        await leitura.CopyToAsync(copia);
        Assert.Equal(bytes, copia.ToArray());
        Assert.True(File.Exists(Path.Combine(_raiz, "2026", "01", "chave")));
    }

    [Fact]
    public async Task SalvarComMesmaChave_NaoDeveSobrescrever()
    {
        var armazenamento = Criar();
        await armazenamento.SalvarAsync(new MemoryStream([1]), "2026/01/chave");

        await Assert.ThrowsAsync<IOException>(() =>
            armazenamento.SalvarAsync(new MemoryStream([2]), "2026/01/chave"));
    }

    [Fact]
    public async Task ChaveComPathTraversal_DeveSerBloqueada()
    {
        var armazenamento = Criar();
        await Assert.ThrowsAsync<InvalidOperationException>(() =>
            armazenamento.SalvarAsync(new MemoryStream([1]), "../externo.txt"));
        await Assert.ThrowsAsync<InvalidOperationException>(() =>
            armazenamento.AbrirLeituraAsync("..\\externo.txt"));
        Assert.False(File.Exists(Path.Combine(Path.GetDirectoryName(_raiz)!, "externo.txt")));
    }

    [Fact]
    public async Task Excluir_RemoveArquivo()
    {
        var armazenamento = Criar();
        await armazenamento.SalvarAsync(new MemoryStream([1]), "2026/01/chave");
        await armazenamento.ExcluirAsync("2026/01/chave");

        Assert.False(File.Exists(Path.Combine(_raiz, "2026", "01", "chave")));
    }
}
