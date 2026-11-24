using Microsoft.EntityFrameworkCore.Storage;
using SupportAtos.Application.Ports;

namespace SupportAtos.Infrastructure.Repositories;

internal sealed class AtualizacaoChamado(IDbContextTransaction transaction) : IAtualizacaoChamado
{
    public Task ConfirmarAsync(CancellationToken cancellationToken = default) => transaction.CommitAsync(cancellationToken);
    public ValueTask DisposeAsync() => transaction.DisposeAsync();
}
