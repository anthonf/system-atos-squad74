namespace SupportAtos.Application.Options;

public sealed class InatividadeClienteOptions
{
    public const string SectionName = "InatividadeCliente";
    public bool Habilitada { get; set; }
    public int PrazoMinutos { get; set; } = 4320;
    public string Acao { get; set; } = "Fechar";

    // Escalonar nao e suportado: nao existe mecanismo de escalonamento no dominio atual.
    public bool Valida() => PrazoMinutos is >= 1 and <= 525600 && Acao == "Fechar";
}
