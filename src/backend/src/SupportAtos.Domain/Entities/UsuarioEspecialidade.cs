namespace SupportAtos.Domain.Entities;

// A categoria de SLA identifica o par produto/categoria sem depender de texto livre.
public sealed class UsuarioEspecialidade
{
    public int UsuarioId { get; private set; }
    public int SlaCategoriaId { get; private set; }
    private UsuarioEspecialidade() { }
    public UsuarioEspecialidade(int usuarioId, int slaCategoriaId)
    {
        if (usuarioId <= 0 || slaCategoriaId <= 0)
            throw new Exceptions.DomainException("Agente e categoria são obrigatórios.");
        UsuarioId = usuarioId;
        SlaCategoriaId = slaCategoriaId;
    }
}
