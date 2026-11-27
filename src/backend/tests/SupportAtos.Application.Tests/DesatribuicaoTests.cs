using SupportAtos.Application.Exceptions;
using SupportAtos.Application.Ports;
using SupportAtos.Application.Services;
using SupportAtos.Application.Tests.Fakes;
using SupportAtos.Domain.Entities;
using SupportAtos.Domain.Enums;
namespace SupportAtos.Application.Tests;

public class DesatribuicaoTests
{
    private sealed class Pedidos : IDesatribuicaoRepository
    {
        public List<SolicitacaoDesatribuicao> Itens = [];
        public List<(int Usuario, string Evento, string Chave)> Avisos = [];
        public Task<IReadOnlyList<SolicitacaoDesatribuicao>> ListarAsync(int? solicitante, string? codigo, CancellationToken ct)
            => Task.FromResult<IReadOnlyList<SolicitacaoDesatribuicao>>(Itens.Where(p => (!solicitante.HasValue || p.SolicitanteId == solicitante) && (codigo == null || codigo == p.CodigoPublico)).ToList());
        public Task<SolicitacaoDesatribuicao?> ObterAsync(Guid id, CancellationToken ct) => Task.FromResult(Itens.SingleOrDefault(p => p.Id == id));
        public Task<bool> PendenteAsync(int chamado, CancellationToken ct) => Task.FromResult(Itens.Any(p => p.ChamadoId == chamado && p.Estado == EstadoDesatribuicao.Pendente));
        public void Adicionar(SolicitacaoDesatribuicao p) => Itens.Add(p);
        public Task NotificarGestoresAsync(string codigo, string evento, string chave, CancellationToken ct) { Notificar(10, codigo, evento, chave); return Task.CompletedTask; }
        public void Notificar(int usuario, string codigo, string evento, string chave) => Avisos.Add((usuario, evento, chave));
        public Task<IReadOnlyList<NotificacaoDesatribuicao>> NotificacoesAsync(int usuario, CancellationToken ct) => throw new NotSupportedException();
        public Task LerAsync(Guid id, int usuario, CancellationToken ct) => throw new NotSupportedException();
    }
    // Contrato transacional simulado somente nos testes de aplicação. Locks PostgreSQL exigem homologação.
    private sealed class Distribuidor(FakeChamadoRepository chamados, Pedidos pedidos) : IDistribuicaoRepository
    {
        private readonly SemaphoreSlim gate = new(1);
        public async Task<Chamado?> ExecutarAsync(string codigo, Func<Chamado, Task> aplicar, CancellationToken ct)
        {
            await gate.WaitAsync(ct);
            try { await Task.Yield(); var c = await chamados.GetByCodigoPublicoAsync(codigo, ct); if (c != null) await aplicar(c); return c; }
            finally { gate.Release(); }
        }
        public Task<IReadOnlyList<int>> ExcluidosAsync(int chamado, CancellationToken ct) => Task.FromResult<IReadOnlyList<int>>(pedidos.Itens.Where(p => p.ChamadoId == chamado && p.Estado == EstadoDesatribuicao.Aceita).Select(p => p.SolicitanteId).ToArray());
        public Task<IReadOnlyList<string>> PendentesAsync(int depois, int tamanho, CancellationToken ct) => Task.FromResult<IReadOnlyList<string>>(chamados.Chamados.Where(c => c.AgenteId == null).Select(c => c.CodigoPublico).ToArray());
        public Task<IReadOnlyList<int>> EspecialidadesAsync(int usuario, CancellationToken ct) => throw new NotSupportedException();
        public Task ConfigurarEspecialidadesAsync(int usuario, IReadOnlyCollection<int> categorias, CancellationToken ct) => throw new NotSupportedException();
    }
    private sealed class Cenario
    {
        public Chamado Chamado = null!;
        public Pedidos Pedidos = new();
        public FakeUsuarioRepository Usuarios = new();
        public FakeChamadoRepository Chamados = new();
        public DistribuicaoService Auto = null!;
        public Distribuidor Dist = null!;
        public DesatribuicaoService Service(PapelUsuario papel, int id) => new(new FakeCurrentUser { Usuario = FakeCurrentUser.ContextoPadrao with { Papel = papel, UsuarioIdInterno = id } }, Pedidos, Dist, Auto);
        public static async Task<Cenario> Criar(bool outro = true)
        {
            var c = new Cenario();
            var sla = SlaCategoria.Criar("Portal", "Login", Prioridade.Alta, 60, 480); sla.SetIdForTest(1);
            c.Chamado = Chamado.Criar("SA-1", 1, 1, sla, "Portal", "Login", "Teste"); c.Chamado.SetIdForTest(1);
            c.Chamado.AtribuirAgente(2, DateTime.UtcNow); await c.Chamados.AddAsync(c.Chamado);
            foreach(var id in outro ? new[] { 2, 3 } : new[] { 2 }) {
                var u = Usuario.Criar("Agente", $"a{id}@example.test", null, PapelUsuario.Agente); u.SetIdForTest(id);
                u.SetForTest("Credencial", UsuarioCredencial.Criar(id, "hash")); u.Especialidades.Add(new UsuarioEspecialidade(id, 1)); await c.Usuarios.AddAsync(u);
            }
            c.Dist = new(c.Chamados, c.Pedidos); c.Auto = new(c.Dist, c.Usuarios, c.Chamados); return c;
        }
    }
    [Fact]
    public async Task CancelamentoLiberaPedidoParaNovoResponsavelEPreservaHistorico()
    {
        var c = await Cenario.Criar();
        var antigo = await c.Service(PapelUsuario.Agente, 2).SolicitarAsync("SA-1", "Motivo", default);
        c.Chamado.AtribuirAgente(3, DateTime.UtcNow, 10);
        antigo.Cancelar(10);
        var novo = await c.Service(PapelUsuario.Agente, 3).SolicitarAsync("SA-1", "Outro motivo", default);
        Assert.Equal(EstadoDesatribuicao.Cancelada, antigo.Estado);
        Assert.Equal(10, antigo.DecisorId);
        Assert.NotNull(antigo.DecididoEm);
        Assert.Equal(EstadoDesatribuicao.Pendente, novo.Estado);
        Assert.Equal(2, c.Pedidos.Itens.Count);
    }
    [Fact]
    public async Task Solicitar_ExigeJustificativa_Responsavel_Unicidade_EMantemAgente()
    {
        var c = await Cenario.Criar(); var agente = c.Service(PapelUsuario.Agente, 2);
        await Assert.ThrowsAsync<SupportAtos.Domain.Exceptions.DomainException>(() => agente.SolicitarAsync("SA-1", "  ", default));
        await Assert.ThrowsAsync<ForbiddenException>(() => c.Service(PapelUsuario.Agente, 3).SolicitarAsync("SA-1", "Motivo", default));
        var p = await agente.SolicitarAsync("SA-1", "  Motivo  ", default);
        Assert.Equal("Motivo", p.Justificativa); Assert.Equal(2, c.Chamado.AgenteId); Assert.Equal(EstadoDesatribuicao.Pendente, p.Estado);
        await Assert.ThrowsAsync<ConflictException>(() => agente.SolicitarAsync("SA-1", "Duplicada", default));
        Assert.Single(c.Pedidos.Avisos); Assert.Contains(c.Chamado.LogsAuditoria, l => l.Acao == "DesatribuicaoSolicitada" && l.ValorNovo!.Contains("Motivo"));
    }
    [Theory]
    [InlineData(PapelUsuario.Admin)] [InlineData(PapelUsuario.Supervisor)]
    public async Task Aceitar_Redistribui_PreservaSlaStatus_EIdempotente(PapelUsuario papel)
    {
        var c = await Cenario.Criar(); var prazo = c.Chamado.SlaPrazo; var status = c.Chamado.Status;
        var p = await c.Service(PapelUsuario.Agente, 2).SolicitarAsync("SA-1", "Motivo", default);
        var gestor = c.Service(papel, 10); await gestor.DecidirAsync(p.Id, true, default); await gestor.DecidirAsync(p.Id, true, default);
        Assert.Equal(3, c.Chamado.AgenteId); Assert.Equal(prazo, c.Chamado.SlaPrazo); Assert.Equal(status, c.Chamado.Status);
        Assert.Equal(10, p.DecisorId); Assert.NotNull(p.DecididoEm); Assert.Equal(EstadoDesatribuicao.Aceita, p.Estado);
        Assert.Single(c.Pedidos.Avisos, n => n.Evento == "Aceita");
        await Assert.ThrowsAsync<ConflictException>(() => gestor.DecidirAsync(p.Id, false, default));
    }
    [Fact]
    public async Task Recusar_MantemResponsavel_ENotificaUmaVez()
    {
        var c = await Cenario.Criar(); var p = await c.Service(PapelUsuario.Agente, 2).SolicitarAsync("SA-1", "Motivo", default);
        var gestor = c.Service(PapelUsuario.Supervisor, 10); await gestor.DecidirAsync(p.Id, false, default); await gestor.DecidirAsync(p.Id, false, default);
        Assert.Equal(2, c.Chamado.AgenteId); Assert.Equal(EstadoDesatribuicao.Recusada, p.Estado); Assert.Single(c.Pedidos.Avisos, n => n.Usuario == 2 && n.Evento == "Recusada");
    }
    [Fact]
    public async Task SemElegivel_Fila_ExclusaoPersiste_NaoRepeteAvisos_NovasTentativasAtribuemOutro()
    {
        var c = await Cenario.Criar(false); var p = await c.Service(PapelUsuario.Agente, 2).SolicitarAsync("SA-1", "Motivo", default);
        await c.Service(PapelUsuario.Admin, 10).DecidirAsync(p.Id, true, default);
        Assert.Null(c.Chamado.AgenteId);
        await c.Auto.RecuperarAsync(0, 100, default); await c.Auto.RecuperarAsync(0, 100, default);
        Assert.Null(c.Chamado.AgenteId); Assert.Single(c.Pedidos.Avisos, n => n.Evento == "NaFila");
        var u = Usuario.Criar("Outro", "outro@example.test", null, PapelUsuario.Agente); u.SetIdForTest(3); u.SetForTest("Credencial", UsuarioCredencial.Criar(3, "hash")); u.Especialidades.Add(new UsuarioEspecialidade(3, 1)); await c.Usuarios.AddAsync(u);
        await c.Auto.RecuperarAsync(0, 100, default); Assert.Equal(3, c.Chamado.AgenteId);
    }
    [Theory]
    [InlineData(true)] [InlineData(false)]
    public async Task Obsoleta_NaoAfetaChamadoEncerradoOuReatribuido(bool encerrar)
    {
        var c = await Cenario.Criar(); var p = await c.Service(PapelUsuario.Agente, 2).SolicitarAsync("SA-1", "Motivo", default);
        if (encerrar) { c.Chamado.MudarStatus(StatusChamado.Resolvido, DateTime.UtcNow); c.Chamado.MudarStatus(StatusChamado.Aberto, DateTime.UtcNow); }
        else { c.Chamado.AtribuirAgente(3, DateTime.UtcNow); c.Chamado.AtribuirAgente(2, DateTime.UtcNow); }
        await Assert.ThrowsAsync<ConflictException>(() => c.Service(PapelUsuario.Admin, 10).DecidirAsync(p.Id, true, default));
        Assert.Equal(2, c.Chamado.AgenteId); Assert.Equal(EstadoDesatribuicao.Pendente, p.Estado);
    }
    [Fact]
    public async Task AgenteECliente_NaoDecidem_ClienteNaoConsulta_GestorNaoSolicita()
    {
        var c = await Cenario.Criar();
        foreach(var papel in new[] { PapelUsuario.Agente, PapelUsuario.Cliente })
            await Assert.ThrowsAsync<ForbiddenException>(() => c.Service(papel, 2).DecidirAsync(Guid.NewGuid(), true, default));
        await Assert.ThrowsAsync<ForbiddenException>(() => c.Service(PapelUsuario.Admin, 10).SolicitarAsync("SA-1", "Motivo", default));
        await Assert.ThrowsAsync<ForbiddenException>(() => c.Service(PapelUsuario.Cliente, 1).ListarAsync(null, default));
        await c.Service(PapelUsuario.Agente, 2).SolicitarAsync("SA-1", "Motivo", default);
        Assert.Empty(await c.Service(PapelUsuario.Agente, 3).ListarAsync(null, default));
    }
    [Fact]
    public async Task DecisoesConcorrentes_ExatamenteUmaVence_SemNotificacaoDuplicada()
    {
        var c = await Cenario.Criar(); var p = await c.Service(PapelUsuario.Agente, 2).SolicitarAsync("SA-1", "Motivo", default);
        async Task<bool> Decidir(bool aceitar) { try { await c.Service(PapelUsuario.Supervisor, 10).DecidirAsync(p.Id, aceitar, default); return true; } catch(ConflictException) { return false; } }
        var resultados = await Task.WhenAll(Decidir(true), Decidir(false));
        Assert.Single(resultados, v => v); Assert.Single(c.Pedidos.Avisos, n => n.Usuario == 2);
        Assert.Equal(p.Estado == EstadoDesatribuicao.Aceita ? 3 : 2, c.Chamado.AgenteId);
    }
}
