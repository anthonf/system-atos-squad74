using System.ComponentModel.DataAnnotations;
using SupportAtos.Domain.Enums;

namespace SupportAtos.Application.DTOs;

public record ConfiguracaoSlaDto(int Id, string Produto, string Categoria, Prioridade Prioridade,
    int TempoResposta, int TempoResolucao, bool Ativo, int Versao);

public record SalvarConfiguracaoSlaInput(
    [Required, MaxLength(100)] string Produto,
    [Required, MaxLength(100)] string Categoria,
    Prioridade Prioridade,
    [Range(1, int.MaxValue)] int TempoResposta,
    [Range(1, int.MaxValue)] int TempoResolucao,
    bool Ativo = true, int? Versao = null);
