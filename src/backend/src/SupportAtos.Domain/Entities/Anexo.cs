namespace SupportAtos.Domain.Entities;

public class Anexo
{
    public int Id { get; private set; }

    public int? InteracaoId { get; private set; }

    public Interacao? Interacao { get; private set; }

    public int ChamadoId { get; private set; }

    public Chamado? Chamado { get; private set; }

    public string NomeArquivo { get; private set; } = string.Empty;

    /// <summary>Mapeado para a coluna caminho (SQL oficial). Nunca exposto em DTOs.</summary>
    public string CaminhoArmazenamento { get; private set; } = string.Empty;

    public int TamanhoBytes { get; private set; }

    public string TipoMime { get; private set; } = string.Empty;

    public string Sha256 { get; private set; } = string.Empty;

    public DateTime CriadoEm { get; private set; }

    protected Anexo()
    {
    }

    private Anexo(
        int interacaoId,
        int chamadoId,
        string nomeArquivo,
        string caminhoArmazenamento,
        int tamanhoBytes,
        string tipoMime,
        string sha256,
        DateTime criadoEm)
    {
        InteracaoId = interacaoId;
        ChamadoId = chamadoId;
        NomeArquivo = nomeArquivo;
        CaminhoArmazenamento = caminhoArmazenamento;
        TamanhoBytes = tamanhoBytes;
        TipoMime = tipoMime;
        Sha256 = sha256;
        CriadoEm = criadoEm;
    }

    public static Anexo Criar(
        Interacao interacao,
        string nomeArquivo,
        string caminhoArmazenamento,
        int tamanhoBytes,
        string tipoMime,
        string sha256,
        DateTime criadoEm)
    {
        if (interacao is null)
        {
            throw new Exceptions.DomainException("A interação do anexo é obrigatória.");
        }

        if (interacao.Id <= 0)
        {
            throw new Exceptions.DomainException("A interação do anexo deve estar persistida.");
        }

        if (string.IsNullOrWhiteSpace(nomeArquivo))
        {
            throw new Exceptions.DomainException("O nome do arquivo é obrigatório.");
        }

        if (string.IsNullOrWhiteSpace(caminhoArmazenamento))
        {
            throw new Exceptions.DomainException("O caminho de armazenamento do anexo é obrigatório.");
        }

        if (tamanhoBytes <= 0)
        {
            throw new Exceptions.DomainException("O tamanho do arquivo deve ser maior que zero.");
        }

        if (string.IsNullOrWhiteSpace(tipoMime))
        {
            throw new Exceptions.DomainException("O tipo MIME do anexo é obrigatório.");
        }

        if (sha256 is null || sha256.Length != 64)
        {
            throw new Exceptions.DomainException("O hash SHA-256 do anexo é inválido.");
        }

        return new Anexo(
            interacao.Id,
            interacao.ChamadoId,
            nomeArquivo.Trim(),
            caminhoArmazenamento.Trim(),
            tamanhoBytes,
            tipoMime.Trim(),
            sha256,
            criadoEm);
    }
}
