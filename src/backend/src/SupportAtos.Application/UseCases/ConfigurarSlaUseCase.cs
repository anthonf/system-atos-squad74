using SupportAtos.Application.Abstractions;
using SupportAtos.Application.DTOs;
using SupportAtos.Application.Exceptions;
using SupportAtos.Application.Ports;
using SupportAtos.Domain.Enums;

namespace SupportAtos.Application.UseCases;

public sealed class ConfigurarSlaUseCase(IConfiguracaoSlaRepository repository, ICurrentUser user)
{
    private void Autorizar()
    {
        if (!user.IsAutenticado || user.UsuarioAtual.Papel != PapelUsuario.Admin)
            throw new ForbiddenException("Somente administradores podem configurar SLA.");
    }
    public Task<IReadOnlyList<ConfiguracaoSlaDto>> Listar(CancellationToken ct)
    {
        Autorizar();
        return repository.ListarAsync(ct);
    }
    public Task<ConfiguracaoSlaDto> Salvar(int? id, SalvarConfiguracaoSlaInput input, CancellationToken ct)
    {
        Autorizar();
        if (string.IsNullOrWhiteSpace(input.Produto) || input.Produto.Trim().Length > 100
            || string.IsNullOrWhiteSpace(input.Categoria) || input.Categoria.Trim().Length > 100
            || !Enum.IsDefined(input.Prioridade) || input.TempoResposta <= 0 || input.TempoResolucao < input.TempoResposta)
            throw new ValidationException("Informe produto, categoria, prioridade e prazos válidos; resolução deve ser maior ou igual à resposta.");
        return repository.SalvarAsync(id, input with { Produto = input.Produto.Trim(), Categoria = input.Categoria.Trim() }, user.UsuarioAtual.UsuarioIdInterno, ct);
    }
}
