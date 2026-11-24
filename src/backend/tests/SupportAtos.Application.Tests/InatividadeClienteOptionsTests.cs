using SupportAtos.Application.Options;

namespace SupportAtos.Application.Tests;

public sealed class InatividadeClienteOptionsTests
{
    [Theory]
    [InlineData(0, "Fechar", false)]
    [InlineData(-1, "Fechar", false)]
    [InlineData(1, "Fechar", true)]
    [InlineData(525600, "Fechar", true)]
    [InlineData(525601, "Fechar", false)]
    [InlineData(60, "Escalonar", false)]
    [InlineData(60, "Outro", false)]
    public void ValidaPrazoEAcao(int prazo, string acao, bool esperado)
        => Assert.Equal(esperado, new InatividadeClienteOptions { PrazoMinutos = prazo, Acao = acao }.Valida());

    [Fact]
    public void PadraoSeguro() { var p = new InatividadeClienteOptions(); Assert.False(p.Habilitada); Assert.True(p.Valida()); Assert.Equal(4320, p.PrazoMinutos); }
}
