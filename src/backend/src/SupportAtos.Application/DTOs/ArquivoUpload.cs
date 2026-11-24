namespace SupportAtos.Application.DTOs;

/// <summary>Upload desacoplado de IFormFile: o chamador fornece um stream fresco por arquivo.</summary>
public sealed record ArquivoUpload(
    string NomeArquivo,
    string? ContentType,
    long Tamanho,
    Func<Stream> AbrirLeitura);
