using System.Text;
using SupportAtos.Application.Exceptions;
using SupportAtos.Application.Validation;

namespace SupportAtos.Application.Tests.Anexos;

public class ValidadorArquivoAnexoTests
{
    private static readonly byte[] Png = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x01, 0x02];
    private static readonly byte[] Pdf = Encoding.ASCII.GetBytes("%PDF-1.7\nconteudo");

    private static Stream StreamDe(byte[] bytes) => new MemoryStream(bytes);

    [Theory]
    [InlineData(".png", "image/png")]
    [InlineData(".PNG", "image/png")]
    [InlineData(".jpg", "image/jpeg")]
    [InlineData(".jpeg", "image/jpeg")]
    [InlineData(".gif", "image/gif")]
    [InlineData(".webp", "image/webp")]
    [InlineData(".pdf", "application/pdf")]
    [InlineData(".txt", "text/plain")]
    [InlineData(".log", "text/plain")]
    [InlineData(".csv", "text/csv")]
    [InlineData(".docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document")]
    [InlineData(".xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")]
    [InlineData(".pptx", "application/vnd.openxmlformats-officedocument.presentationml.presentation")]
    public async Task ExtensoesPermitidas_DevemDerivarMimeDoServidor(string extensao, string mimeEsperado)
    {
        byte[] conteudo = extensao.ToLowerInvariant() switch
        {
            ".png" => Png,
            ".jpg" or ".jpeg" => [0xFF, 0xD8, 0xFF, 0xE0],
            ".gif" => Encoding.ASCII.GetBytes("GIF89a"),
            ".webp" => Encoding.ASCII.GetBytes("RIFF0000WEBP"),
            ".pdf" => Pdf,
            ".docx" or ".xlsx" or ".pptx" => [0x50, 0x4B, 0x03, 0x04, 0x00],
            _ => Encoding.UTF8.GetBytes("linha\noutra linha")
        };

        var resultado = await ValidadorArquivoAnexo.ValidarAsync($"arquivo{extensao}", StreamDe(conteudo));

        Assert.Equal(mimeEsperado, resultado.TipoMime);
        Assert.Equal(extensao, resultado.Extensao, ignoreCase: true);
    }

    [Theory]
    [InlineData(".svg")]
    [InlineData(".html")]
    [InlineData(".htm")]
    [InlineData(".js")]
    [InlineData(".exe")]
    [InlineData(".bat")]
    [InlineData(".cmd")]
    [InlineData(".ps1")]
    [InlineData(".sh")]
    [InlineData(".jar")]
    [InlineData(".zip")]
    [InlineData(".rar")]
    [InlineData(".7z")]
    [InlineData(".doc")]
    [InlineData(".xls")]
    [InlineData(".ppt")]
    [InlineData(".docm")]
    [InlineData(".xlsm")]
    public async Task ExtensoesNaoPermitidas_DevemSerRejeitadas(string extensao)
    {
        await Assert.ThrowsAsync<UnsupportedFileTypeException>(() =>
            ValidadorArquivoAnexo.ValidarAsync($"arquivo{extensao}", StreamDe(Pdf)));
    }

    [Fact]
    public async Task AssinaturaInconsistente_DeveSerRejeitada()
    {
        await Assert.ThrowsAsync<UnsupportedFileTypeException>(() =>
            ValidadorArquivoAnexo.ValidarAsync("falso.png", StreamDe(Pdf)));
    }

    [Fact]
    public async Task ArquivoVazio_DeveSerRejeitado()
    {
        await Assert.ThrowsAsync<ValidationException>(() =>
            ValidadorArquivoAnexo.ValidarAsync("vazio.png", StreamDe([])));
    }

    [Fact]
    public async Task TextoComByteNulo_DeveSerRejeitado()
    {
        await Assert.ThrowsAsync<UnsupportedFileTypeException>(() =>
            ValidadorArquivoAnexo.ValidarAsync("ruim.txt", StreamDe([(byte)'a', 0x00, (byte)'b'])));
    }

    [Fact]
    public void NomeComSeparadoresDeCaminho_DeveSerSanitizado()
    {
        Assert.Equal("a.png", ValidadorArquivoAnexo.SanitizarNome(@"..\..\a.png"));
        Assert.Equal("a.png", ValidadorArquivoAnexo.SanitizarNome("/tmp/pasta/a.png"));
    }

    [Fact]
    public async Task NomeComDuplaExtensao_NaoDeveBurlarAllowlist()
    {
        await Assert.ThrowsAsync<UnsupportedFileTypeException>(() =>
            ValidadorArquivoAnexo.ValidarAsync("a.png.exe", StreamDe(Png)));
    }

    [Fact]
    public void NomeComRtlo_DeveRemoverCaractereBidi()
    {
        var nome = ValidadorArquivoAnexo.SanitizarNome("a\u202Egnp.png");
        Assert.DoesNotContain('\u202E', nome);
        Assert.EndsWith(".png", nome);
    }

    [Theory]
    [InlineData("")]
    [InlineData("...")]
    [InlineData("arquivo.")]
    [InlineData("arquivo ")]
    public void NomesInvalidos_DevemSerRejeitados(string nome)
    {
        Assert.Throws<ValidationException>(() => ValidadorArquivoAnexo.SanitizarNome(nome));
    }

    [Fact]
    public void NomeLongo_DeveSerLimitadoPreservandoExtensao()
    {
        var nome = ValidadorArquivoAnexo.SanitizarNome($"{new string('a', 300)}.png");
        Assert.Equal(ValidadorArquivoAnexo.TamanhoMaximoNome, nome.Length);
        Assert.EndsWith(".png", nome);
    }

    [Fact]
    public async Task ContentTypeDoCliente_NaoDeveAlterarMimeDerivado()
    {
        var resultado = await ValidadorArquivoAnexo.ValidarAsync("relatorio.csv", StreamDe(Encoding.UTF8.GetBytes("a,b\n1,2")));
        Assert.Equal("text/csv", resultado.TipoMime);
    }
}
