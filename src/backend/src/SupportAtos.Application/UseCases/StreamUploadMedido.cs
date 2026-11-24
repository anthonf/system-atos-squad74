using System.Security.Cryptography;

namespace SupportAtos.Application.UseCases;

internal sealed class HashCalculator : IDisposable
{
    private readonly IncrementalHash _hash = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);

    public long Tamanho { get; private set; }

    public void Append(ReadOnlySpan<byte> bytes)
    {
        Tamanho += bytes.Length;
        _hash.AppendData(bytes);
    }

    public string ObterSha256() => Convert.ToHexString(_hash.GetHashAndReset());

    public void Dispose() => _hash.Dispose();
}

/// <summary>
/// Wrapper de streaming que conta os bytes reais lidos, limita por arquivo e calcula SHA-256
/// sem carregar o arquivo inteiro em memória.
/// </summary>
internal sealed class StreamUploadMedido : Stream
{
    private readonly Stream _origem;
    private readonly long _limite;
    private readonly HashCalculator _hash;

    public StreamUploadMedido(Stream origem, long limite, HashCalculator hash)
    {
        _origem = origem;
        _limite = limite;
        _hash = hash;
    }

    public long Tamanho => _hash.Tamanho;

    public override bool CanRead => true;

    public override bool CanSeek => false;

    public override bool CanWrite => false;

    public override long Length => throw new NotSupportedException();

    public override long Position
    {
        get => throw new NotSupportedException();
        set => throw new NotSupportedException();
    }

    public override void Flush()
    {
    }

    public override int Read(byte[] buffer, int offset, int count)
    {
        var lidos = _origem.Read(buffer, offset, count);
        Registrar(buffer.AsSpan(offset, lidos));
        return lidos;
    }

    public override async ValueTask<int> ReadAsync(
        Memory<byte> buffer, CancellationToken cancellationToken = default)
    {
        var lidos = await _origem.ReadAsync(buffer, cancellationToken);
        Registrar(buffer.Span[..lidos]);
        return lidos;
    }

    public override Task<int> ReadAsync(
        byte[] buffer, int offset, int count, CancellationToken cancellationToken)
        => ReadAsync(buffer.AsMemory(offset, count), cancellationToken).AsTask();

    public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();

    public override void SetLength(long value) => throw new NotSupportedException();

    public override void Write(byte[] buffer, int offset, int count) => throw new NotSupportedException();

    protected override void Dispose(bool disposing)
    {
        if (disposing)
        {
            _origem.Dispose();
        }

        base.Dispose(disposing);
    }

    private void Registrar(ReadOnlySpan<byte> bytes)
    {
        if (bytes.Length == 0)
        {
            return;
        }

        if (_hash.Tamanho + bytes.Length > _limite)
        {
            throw new Exceptions.PayloadTooLargeException("O arquivo excede o tamanho máximo permitido.");
        }

        _hash.Append(bytes);
    }
}
