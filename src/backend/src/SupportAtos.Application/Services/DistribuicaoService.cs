using SupportAtos.Application.DTOs;
using SupportAtos.Application.Exceptions;
using SupportAtos.Application.Ports;
using SupportAtos.Domain.Entities;
using SupportAtos.Domain.Enums;

namespace SupportAtos.Application.Services;

public sealed record ResultadoDistribuicao(string CodigoPublico, int Id, int? AgenteId, string Resultado);
public sealed record LoteDistribuicao(int Avaliados, int ProximoId);

public sealed class DistribuicaoService(IDistribuicaoRepository distribuicao,
    IUsuarioRepository usuarios, IChamadoRepository chamados)
{
    // Evolução do algoritmo existente: menor carga; ID crescente desempata.
    public async Task<int?> EscolherAgenteAsync(Chamado chamado, CancellationToken ct, int? excluir = null)
    {
        var excluidos = await distribuicao.ExcluidosAsync(chamado.Id, ct);
        int? melhor = null;
        var menorCarga = int.MaxValue;
        foreach (var agente in (await usuarios.ListarAgentesAsync(ct)).OrderBy(a => a.Id))
        {
            if (agente.Id == excluir || excluidos.Contains(agente.Id) || agente.Papel != PapelUsuario.Agente || agente.Credencial?.Ativo != true
                || !agente.Especialidades.Any(e => e.SlaCategoriaId == chamado.SlaCategoriaId)) continue;
            var carga = await chamados.ContarAbertosPorAgenteAsync(agente.Id, ct);
            if (carga < menorCarga) { menorCarga = carga; melhor = agente.Id; }
        }
        return melhor;
    }

    public async Task<ResultadoDistribuicao> AtribuirAsync(string codigo, CancellationToken ct)
    {
        var resultado = "JaAtribuido";
        var chamado = await distribuicao.ExecutarAsync(codigo, async c =>
        {
            if (c.AgenteId.HasValue) return;
            if (c.Status is StatusChamado.Resolvido or StatusChamado.Fechado) { resultado = "Encerrado"; return; }
            var agenteId = await EscolherAgenteAsync(c, ct);
            resultado = agenteId.HasValue ? "Atribuido" : "NaFila";
            if (agenteId.HasValue) c.AtribuirAgente(agenteId, DateTime.UtcNow, automatico: true);
        }, ct) ?? throw new NotFoundException($"Chamado '{codigo}' não encontrado.");
        return new(chamado.CodigoPublico, chamado.Id, chamado.AgenteId, resultado);
    }

    public async Task<LoteDistribuicao> RecuperarAsync(int depoisId, int tamanho, CancellationToken ct)
    {
        if (depoisId < 0 || tamanho is < 1 or > 100)
            throw new ValidationException("depoisId >= 0 e tamanho entre 1 e 100 são obrigatórios.");
        var codigos = await distribuicao.PendentesAsync(depoisId, tamanho, ct);
        var cursor = depoisId;
        foreach (var codigo in codigos)
            cursor = (await AtribuirAsync(codigo, ct)).Id;
        return new(codigos.Count, cursor);
    }
}
