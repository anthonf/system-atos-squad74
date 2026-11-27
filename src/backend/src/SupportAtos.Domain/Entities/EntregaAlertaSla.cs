using SupportAtos.Domain.Enums;

namespace SupportAtos.Domain.Entities;

/// <summary>Estado duravel de entrega. Nao armazena endereco, conteudo ou segredo de integracao.</summary>
public class EntregaAlertaSla
{
    public Guid Id { get; private set; }
    public Guid AlertaSlaId { get; private set; }
    public int DestinatarioId { get; private set; }
    public CanalAlertaSla Canal { get; private set; }
    public StatusEntregaAlertaSla Status { get; private set; }
    public int Tentativas { get; private set; }
    public DateTime CriadoEm { get; private set; }
    public DateTime? ProximaTentativaEm { get; private set; }
    public Guid? TokenReserva { get; private set; }
    public DateTime? ReservadaAte { get; private set; }
    public DateTime? EnviadaEm { get; private set; }
    public DateTime? LidaEm { get; private set; }

    private EntregaAlertaSla() { }

    public static EntregaAlertaSla Criar(Guid alertaId, int destinatarioId, CanalAlertaSla canal, DateTime agora)
    {
        if (alertaId == Guid.Empty || destinatarioId <= 0 || !Enum.IsDefined(canal))
            throw new ArgumentException("Identificacao da entrega invalida.");
        if (agora.Kind != DateTimeKind.Utc) throw new ArgumentException("A entrega deve usar UTC.");
        return new EntregaAlertaSla
        {
            Id = Guid.NewGuid(), AlertaSlaId = alertaId, DestinatarioId = destinatarioId,
            Canal = canal, Status = StatusEntregaAlertaSla.Pendente, CriadoEm = agora
        };
    }
}
