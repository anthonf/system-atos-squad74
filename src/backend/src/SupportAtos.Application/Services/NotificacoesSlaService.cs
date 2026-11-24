using SupportAtos.Application.Abstractions;
using SupportAtos.Application.DTOs;
using SupportAtos.Application.Exceptions;
using SupportAtos.Application.Ports;
using SupportAtos.Domain.Enums;

namespace SupportAtos.Application.Services;

public sealed class NotificacoesSlaService(INotificacaoSlaRepository repository, ICurrentUser currentUser, TimeProvider relogio)
{
    private int Destinatario()
    {
        var usuario = currentUser.UsuarioAtual;
        if (usuario.Papel is not (PapelUsuario.Agente or PapelUsuario.Supervisor or PapelUsuario.Admin))
            throw new ForbiddenException("Notificacoes internas sao exclusivas da equipe.");
        return usuario.UsuarioIdInterno;
    }

    public Task<PaginaNotificacoesSlaDto> ListarAsync(int pagina, int tamanho, CancellationToken cancellationToken = default)
    {
        if (pagina is < 1 or > 10000 || tamanho is < 1 or > 100) throw new ArgumentOutOfRangeException(nameof(pagina));
        return repository.ListarAsync(Destinatario(), pagina, tamanho, cancellationToken);
    }
    public async Task<ContagemNotificacoesSlaDto> ContarAsync(CancellationToken cancellationToken = default)
        => new(await repository.ContarNaoLidasAsync(Destinatario(), cancellationToken));
    public async Task MarcarLidaAsync(Guid id, CancellationToken cancellationToken = default)
    {
        if (!await repository.MarcarLidaAsync(Destinatario(), id, relogio.GetUtcNow().UtcDateTime, cancellationToken))
            throw new NotFoundException("Notificacao nao encontrada.");
    }
    public Task MarcarTodasLidasAsync(CancellationToken cancellationToken = default)
        => repository.MarcarTodasLidasAsync(Destinatario(), relogio.GetUtcNow().UtcDateTime, cancellationToken);
}
