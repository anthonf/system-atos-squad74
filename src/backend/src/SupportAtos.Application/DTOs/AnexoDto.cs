namespace SupportAtos.Application.DTOs;

public record AnexoDto(
    int Id,
    int InteracaoId,
    string NomeArquivo,
    string TipoMime,
    int TamanhoBytes,
    DateTime CriadoEm);
