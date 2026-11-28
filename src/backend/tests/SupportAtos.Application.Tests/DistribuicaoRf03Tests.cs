using SupportAtos.Application.DTOs;
using SupportAtos.Application.Services;
using SupportAtos.Application.Tests.Fakes;
using SupportAtos.Application.UseCases;
using SupportAtos.Domain.Entities;
using SupportAtos.Domain.Enums;

namespace SupportAtos.Application.Tests;

public sealed class DistribuicaoRf03Tests
{
    private static async Task<(DistribuicaoService service, FakeChamadoRepository chamados, FakeUsuarioRepository usuarios, Chamado ticket)> Preparar()
    {
        var chamados = new FakeChamadoRepository();
        var usuarios = new FakeUsuarioRepository();
        var sla = SlaCategoria.Criar("Portal", "Login", Prioridade.Alta, 1, 4);
        sla.SetIdForTest(10);
        var ticket = Chamado.Criar("SA-1", 1, 1, sla, "Portal", "Login", "Sintético");
        ticket.SetIdForTest(1);
        await chamados.AddAsync(ticket);
        // Inserção fora de ordem para comprovar desempate explícito.
        foreach (var id in new[] { 3, 2, 4, 5, 6 })
        {
            var a = Usuario.Criar("Sintético", $"a{id}@example.test", null, id == 6 ? PapelUsuario.Supervisor : PapelUsuario.Agente);
            a.SetIdForTest(id);
            a.SetForTest("Credencial", id == 4 ? UsuarioCredencial.CriarPendente(id, new string('a', 64), DateTime.UtcNow.AddHours(1)) : UsuarioCredencial.Criar(id, "hash-sintetico"));
            a.Especialidades.Add(new UsuarioEspecialidade(id, id == 5 ? 11 : 10));
            await usuarios.AddAsync(a);
        }
        return (new(new FakeDistribuicaoRepository(chamados), usuarios, chamados), chamados, usuarios, ticket);
    }

    [Fact]
    public async Task MenorCarga_EmpatePorId_AtivoEEspecialidade()
    {
        var c = await Preparar();
        Assert.Equal(2, await c.service.EscolherAgenteAsync(c.ticket, default));
        var ocupado = Chamado.Criar("SA-2", 1, 1, SlaCategoria.Criar("Portal", "Login", Prioridade.Alta, 1, 4), "Portal", "Login", "Ocupado");
        ocupado.SetIdForTest(2); ocupado.AtribuirAgente(2, DateTime.UtcNow);
        await c.chamados.AddAsync(ocupado);
        var r = await c.service.AtribuirAsync("SA-1", default);
        Assert.Equal("Atribuido", r.Resultado); Assert.Equal(3, r.AgenteId);
        var log = Assert.Single(c.ticket.LogsAuditoria, l => l.Acao == "AtribuicaoAutomatica");
        Assert.Null(log.UsuarioId); Assert.Null(log.ValorAnterior); Assert.Equal("3", log.ValorNovo);
    }

    [Fact]
    public async Task SemElegiveis_MantemFilaSemAuditoriaDeAtribuicao()
    {
        var c = await Preparar();
        foreach (var a in c.usuarios.Usuarios) a.Especialidades.Clear();
        var r = await c.service.AtribuirAsync("SA-1", default);
        Assert.Equal("NaFila", r.Resultado); Assert.Null(c.ticket.AgenteId);
        Assert.DoesNotContain(c.ticket.LogsAuditoria, l => l.CampoAlterado == "agente_id");
    }

    [Fact]
    public async Task EventoRepetido_NaoDuplica_EPreservaReatribuicaoManual()
    {
        var c = await Preparar();
        await c.service.AtribuirAsync("SA-1", default);
        var instante = c.ticket.AtualizadoEm;
        Assert.Equal("JaAtribuido", (await c.service.AtribuirAsync("SA-1", default)).Resultado);
        Assert.Equal(instante, c.ticket.AtualizadoEm);
        Assert.Single(c.ticket.LogsAuditoria, l => l.CampoAlterado == "agente_id");
        var manual = new AtribuirAgenteUseCase(new FakeCurrentUser { Usuario = FakeCurrentUser.ContextoPadrao with { Papel = PapelUsuario.Supervisor } },
            c.chamados, c.usuarios, new FakeDistribuicaoRepository(c.chamados));
        await manual.Handle("SA-1", new AtribuirAgenteInput(3));
        await c.service.AtribuirAsync("SA-1", default);
        await manual.Handle("SA-1", new AtribuirAgenteInput(Automatico: true));
        Assert.Equal(3, c.ticket.AgenteId);
        Assert.Equal(2, c.ticket.LogsAuditoria.Count(l => l.CampoAlterado == "agente_id"));
    }
}
