using SupportAtos.Domain.Enums;

namespace SupportAtos.Domain.Entities;

/// <summary>Registro imutavel do primeiro alerta do SLA original, independente de reaberturas.</summary>
public class AlertaSla
{
    public Guid Id { get; private set; }
    public int ChamadoId { get; private set; }
    public DimensaoSla Dimensao { get; private set; }
    public NivelAlertaSla Nivel { get; private set; }
    public DateTime Prazo { get; private set; }
    public DateTime AvaliadoEm { get; private set; }
    public ICollection<EntregaAlertaSla> Entregas { get; private set; } = new List<EntregaAlertaSla>();

    private AlertaSla() { }

    public static AlertaSla Criar(int chamadoId, DimensaoSla dimensao, NivelAlertaSla nivel,
        DateTime prazo, DateTime avaliadoEm, IEnumerable<int> destinatarios)
    {
        if (chamadoId <= 0 || !Enum.IsDefined(dimensao) || !Enum.IsDefined(nivel))
            throw new ArgumentException("Identificacao do alerta invalida.");
        if (prazo.Kind != DateTimeKind.Utc || avaliadoEm.Kind != DateTimeKind.Utc)
            throw new ArgumentException("Os instantes do alerta devem usar UTC.");
        var alerta = new AlertaSla
        {
            Id = Guid.NewGuid(), ChamadoId = chamadoId, Dimensao = dimensao,
            Nivel = nivel, Prazo = prazo, AvaliadoEm = avaliadoEm
        };
        foreach (var destinatario in destinatarios.Distinct().Order())
            foreach (var canal in Enum.GetValues<CanalAlertaSla>())
                alerta.Entregas.Add(EntregaAlertaSla.Criar(alerta.Id, destinatario, canal, avaliadoEm));
        return alerta;
    }
}
