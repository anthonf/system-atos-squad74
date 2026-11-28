using SupportAtos.Domain.Exceptions;
namespace SupportAtos.Domain.Entities;

public enum EstadoDesatribuicao { Pendente, Aceita, Recusada, Cancelada }

public class SolicitacaoDesatribuicao
{
    public Guid Id { get; private set; } = Guid.NewGuid();
    public int ChamadoId { get; private set; }
    public string CodigoPublico { get; private set; } = "";
    public int SolicitanteId { get; private set; }
    public int VersaoAtribuicao { get; private set; }
    public string Justificativa { get; private set; } = "";
    public EstadoDesatribuicao Estado { get; private set; }
    public int? DecisorId { get; private set; }
    public DateTime CriadoEm { get; private set; } = DateTime.UtcNow;
    public DateTime? DecididoEm { get; private set; }
    private SolicitacaoDesatribuicao() { }
    public SolicitacaoDesatribuicao(Chamado chamado, int solicitante, string justificativa)
    {
        if (string.IsNullOrWhiteSpace(justificativa) || justificativa.Trim().Length > 2000)
            throw new DomainException("Informe justificativa entre 1 e 2000 caracteres.");
        ChamadoId = chamado.Id; CodigoPublico = chamado.CodigoPublico;
        SolicitanteId = solicitante; VersaoAtribuicao = chamado.VersaoAtribuicao;
        Justificativa = justificativa.Trim();
    }
    public string? SolicitanteNome { get; set; }
    public string? DecisorNome { get; set; }
    public void Cancelar(int? executor)
    {
        if (Estado != EstadoDesatribuicao.Pendente) return;
        Estado = EstadoDesatribuicao.Cancelada; DecisorId = executor; DecididoEm = DateTime.UtcNow;
    }
    public void Decidir(bool aceitar, int decisor)
    {
        if (Estado != EstadoDesatribuicao.Pendente) throw new DomainException("Solicitação já decidida.");
        Estado = aceitar ? EstadoDesatribuicao.Aceita : EstadoDesatribuicao.Recusada;
        DecisorId = decisor; DecididoEm = DateTime.UtcNow;
    }
}

public class NotificacaoDesatribuicao
{
    public Guid Id { get; private set; } = Guid.NewGuid();
    public int UsuarioId { get; private set; }
    public string CodigoPublico { get; private set; } = "";
    public string Evento { get; private set; } = "";
    public string Chave { get; private set; } = "";
    public DateTime CriadoEm { get; private set; } = DateTime.UtcNow;
    public DateTime? LidaEm { get; private set; }
    private NotificacaoDesatribuicao() { }
    public NotificacaoDesatribuicao(int usuarioId, string codigo, string evento, string chave)
    { UsuarioId = usuarioId; CodigoPublico = codigo; Evento = evento; Chave = chave; }
    public void Ler() => LidaEm ??= DateTime.UtcNow;
}
