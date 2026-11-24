namespace SupportAtos.Application.Ports;

// Bloqueio e leitura da entidade devem ocorrer na mesma transacao que a gravacao.
public interface IAtualizacaoChamado : IAsyncDisposable
{
    Task ConfirmarAsync(CancellationToken cancellationToken = default);
}
