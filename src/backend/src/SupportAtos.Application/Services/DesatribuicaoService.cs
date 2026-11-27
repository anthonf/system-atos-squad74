using System.Text.Json;
using SupportAtos.Application.Abstractions;
using SupportAtos.Application.Exceptions;
using SupportAtos.Application.Ports;
using SupportAtos.Domain.Entities;
using SupportAtos.Domain.Enums;
namespace SupportAtos.Application.Services;

public sealed class DesatribuicaoService(ICurrentUser user, IDesatribuicaoRepository pedidos,
    IDistribuicaoRepository distribuicao, DistribuicaoService automatica)
{
    private bool Gestor => user.UsuarioAtual.Papel is PapelUsuario.Admin or PapelUsuario.Supervisor;
    private int Usuario => user.UsuarioAtual.UsuarioIdInterno;
    public Task<IReadOnlyList<SolicitacaoDesatribuicao>> ListarAsync(string? codigo, CancellationToken ct)
    {
        if (!Gestor && user.UsuarioAtual.Papel != PapelUsuario.Agente) throw new ForbiddenException("Acesso interno obrigatório.");
        return pedidos.ListarAsync(Gestor ? null : Usuario, codigo, ct);
    }
    public async Task<SolicitacaoDesatribuicao> SolicitarAsync(string codigo, string justificativa, CancellationToken ct)
    {
        if (user.UsuarioAtual.Papel != PapelUsuario.Agente) throw new ForbiddenException("Apenas agentes podem solicitar.");
        SolicitacaoDesatribuicao? pedido = null;
        await distribuicao.ExecutarAsync(codigo, async c =>
        {
            if (c.AgenteId != Usuario) throw new ForbiddenException("Chamado não atribuído ao solicitante.");
            if (c.Status is StatusChamado.Resolvido or StatusChamado.Fechado) throw new ConflictException("Chamado encerrado.");
            if (await pedidos.PendenteAsync(c.Id, ct)) throw new ConflictException("Já existe solicitação pendente.");
            pedido = new(c, Usuario, justificativa);
            pedidos.Adicionar(pedido);
            Auditar(c, pedido, "DesatribuicaoSolicitada");
            await pedidos.NotificarGestoresAsync(codigo, "Pendente", pedido.Id.ToString(), ct);
        }, ct);
        return pedido ?? throw new NotFoundException("Chamado não encontrado.");
    }
    public async Task<SolicitacaoDesatribuicao> DecidirAsync(Guid id, bool aceitar, CancellationToken ct)
    {
        if (!Gestor) throw new ForbiddenException("Apenas gestores podem decidir.");
        var referencia = await pedidos.ObterAsync(id, ct) ?? throw new NotFoundException("Solicitação não encontrada.");
        SolicitacaoDesatribuicao? pedido = null;
        await distribuicao.ExecutarAsync(referencia.CodigoPublico, async c =>
        {
            // Releitura sob lock: uma decisão concorrente pode ter concluído durante a espera.
            pedido = await pedidos.ObterAsync(id, ct) ?? throw new NotFoundException("Solicitação não encontrada.");
            var esperado = aceitar ? EstadoDesatribuicao.Aceita : EstadoDesatribuicao.Recusada;
            if (pedido.Estado == esperado) return; // retry idempotente
            if (pedido.Estado != EstadoDesatribuicao.Pendente) throw new ConflictException("Solicitação já decidida.");
            if (aceitar && (c.AgenteId != pedido.SolicitanteId || c.VersaoAtribuicao != pedido.VersaoAtribuicao
                || c.Status is StatusChamado.Resolvido or StatusChamado.Fechado))
                throw new ConflictException("Solicitação obsoleta: chamado encerrado ou reatribuído.");
            pedido.Decidir(aceitar, Usuario);
            Auditar(c, pedido, "DesatribuicaoDecidida");
            pedidos.Notificar(pedido.SolicitanteId, c.CodigoPublico, pedido.Estado.ToString(), pedido.Id.ToString());
            if (!aceitar) return;
            c.AtribuirAgente(null, DateTime.UtcNow, Usuario);
            // A exclusão adicional cobre o pedido ainda não persistido na mesma transação.
            var agente = await automatica.EscolherAgenteAsync(c, ct, pedido.SolicitanteId);
            if (agente.HasValue) c.AtribuirAgente(agente, DateTime.UtcNow, Usuario, automatico: true);
            else await pedidos.NotificarGestoresAsync(c.CodigoPublico, "NaFila", $"{pedido.Id}:fila", ct);
        }, ct);
        return pedido ?? throw new NotFoundException("Chamado não encontrado.");
    }
    private void Auditar(Chamado c, SolicitacaoDesatribuicao p, string acao)
        => c.LogsAuditoria.Add(LogAuditoria.Registrar(c.Id, Usuario, acao,
            "solicitacao_desatribuicao", valorNovo: JsonSerializer.Serialize(p)));
}
