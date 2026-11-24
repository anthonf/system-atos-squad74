using System.Text;
using SupportAtos.Application.Exceptions;

namespace SupportAtos.Application.Validation;

public sealed record ArquivoAnexoValidado(string NomeArquivo, string Extensao, string TipoMime);

/// <summary>Regras puras de nome/extensão/assinatura; nenhuma operação de I/O com arquivos.</summary>
public static class ValidadorArquivoAnexo
{
    public const int TamanhoMaximoCabecalho = 8192;
    public const int TamanhoMaximoNome = 255;

    public static readonly IReadOnlyList<string> ExtensoesPadrao =
    [
        ".png", ".jpg", ".jpeg", ".gif", ".webp", ".pdf", ".txt", ".log", ".csv",
        ".docx", ".xlsx", ".pptx"
    ];

    private static readonly IReadOnlyDictionary<string, string> Mimes = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
    {
        [".png"] = "image/png",
        [".jpg"] = "image/jpeg",
        [".jpeg"] = "image/jpeg",
        [".gif"] = "image/gif",
        [".webp"] = "image/webp",
        [".pdf"] = "application/pdf",
        [".txt"] = "text/plain",
        [".log"] = "text/plain",
        [".csv"] = "text/csv",
        [".docx"] = "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        [".xlsx"] = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        [".pptx"] = "application/vnd.openxmlformats-officedocument.presentationml.presentation"
    };

    public static string SanitizarNome(string? nome)
    {
        if (string.IsNullOrWhiteSpace(nome))
        {
            throw new ValidationException("O nome do arquivo é obrigatório.");
        }

        var ultimoSegmento = nome.Replace('\\', '/').Split('/')[^1];
        var semCaracteresEspeciais = new string(ultimoSegmento
            .Where(c => !char.IsControl(c) && !EhCaractereBidi(c) && c is not ('/' or '\\'))
            .ToArray())
            .Normalize(NormalizationForm.FormC);

        if (semCaracteresEspeciais.Length == 0 || semCaracteresEspeciais.All(c => c == '.')
            || semCaracteresEspeciais.EndsWith('.') || semCaracteresEspeciais.EndsWith(' '))
        {
            throw new ValidationException("O nome do arquivo é inválido.");
        }

        var limpo = semCaracteresEspeciais.Trim();

        var extensao = Path.GetExtension(limpo);
        if (extensao.Length == 0 || extensao.Length >= TamanhoMaximoNome)
        {
            return extensao.Length == 0 ? limpo[..Math.Min(limpo.Length, TamanhoMaximoNome)] : Truncar(limpo, extensao);
        }

        return limpo.Length <= TamanhoMaximoNome ? limpo : Truncar(limpo, extensao);
    }

    public static async Task<ArquivoAnexoValidado> ValidarAsync(
        string nomeArquivo,
        Stream cabecalho,
        IReadOnlyList<string>? extensoesPermitidas = null,
        CancellationToken cancellationToken = default)
    {
        var nome = SanitizarNome(nomeArquivo);
        var extensao = Path.GetExtension(nome);
        var permitidas = extensoesPermitidas ?? ExtensoesPadrao;

        if (extensao.Length == 0 || !permitidas.Any(e => string.Equals(e, extensao, StringComparison.OrdinalIgnoreCase)))
        {
            throw new UnsupportedFileTypeException("Extensão de arquivo não permitida.");
        }

        if (!Mimes.TryGetValue(extensao, out var mime))
        {
            throw new UnsupportedFileTypeException("Tipo de arquivo não reconhecido.");
        }

        var bytes = await LerCabecalhoAsync(cabecalho, cancellationToken);
        if (bytes.Length == 0)
        {
            throw new ValidationException("Arquivos vazios não podem ser anexados.");
        }

        if (!AssinaturaCorresponde(extensao, bytes))
        {
            throw new UnsupportedFileTypeException("A assinatura do arquivo não corresponde à extensão informada.");
        }

        return new ArquivoAnexoValidado(nome, extensao, mime);
    }

    private static string Truncar(string nome, string extensao)
    {
        var tamanhoBase = TamanhoMaximoNome - extensao.Length;
        return string.Concat(nome.AsSpan(0, tamanhoBase), extensao);
    }

    private static bool EhCaractereBidi(char c) => c is '\u200E' or '\u200F' or '\u202A' or '\u202B'
        or '\u202C' or '\u202D' or '\u202E' or '\u2066' or '\u2067' or '\u2068' or '\u2069';

    private static async Task<byte[]> LerCabecalhoAsync(Stream stream, CancellationToken cancellationToken)
    {
        using var cabecalho = new MemoryStream();
        var buffer = new byte[TamanhoMaximoCabecalho];
        while (cabecalho.Length < TamanhoMaximoCabecalho)
        {
            var lidos = await stream.ReadAsync(buffer.AsMemory(0, (int)Math.Min(buffer.Length, TamanhoMaximoCabecalho - cabecalho.Length)), cancellationToken);
            if (lidos == 0)
            {
                break;
            }

            cabecalho.Write(buffer, 0, lidos);
        }

        return cabecalho.ToArray();
    }

    private static bool AssinaturaCorresponde(string extensao, byte[] b)
    {
        if (string.Equals(extensao, ".png", StringComparison.OrdinalIgnoreCase))
        {
            return ComecaCom(b, [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]);
        }

        if (extensao.Equals(".jpg", StringComparison.OrdinalIgnoreCase)
            || extensao.Equals(".jpeg", StringComparison.OrdinalIgnoreCase))
        {
            return b.Length >= 3 && b[0] == 0xFF && b[1] == 0xD8 && b[2] == 0xFF;
        }

        if (extensao.Equals(".gif", StringComparison.OrdinalIgnoreCase))
        {
            return ComecaCom(b, Encoding.ASCII.GetBytes("GIF87a")) || ComecaCom(b, Encoding.ASCII.GetBytes("GIF89a"));
        }

        if (extensao.Equals(".webp", StringComparison.OrdinalIgnoreCase))
        {
            return b.Length >= 12 && ComecaCom(b, Encoding.ASCII.GetBytes("RIFF"))
                && b[8] == 'W' && b[9] == 'E' && b[10] == 'B' && b[11] == 'P';
        }

        if (extensao.Equals(".pdf", StringComparison.OrdinalIgnoreCase))
        {
            return ComecaCom(b, Encoding.ASCII.GetBytes("%PDF-"));
        }

        if (extensao.Equals(".docx", StringComparison.OrdinalIgnoreCase)
            || extensao.Equals(".xlsx", StringComparison.OrdinalIgnoreCase)
            || extensao.Equals(".pptx", StringComparison.OrdinalIgnoreCase))
        {
            return ComecaCom(b, [0x50, 0x4B, 0x03, 0x04]);
        }

        return !b.Contains((byte)0);
    }

    private static bool ComecaCom(byte[] bytes, byte[] prefixo)
        => bytes.Length >= prefixo.Length && bytes.AsSpan(0, prefixo.Length).SequenceEqual(prefixo);
}
