using SupportAtos.Application.Abstractions;
using SupportAtos.Application.Exceptions;
using SupportAtos.Application.Ports;
using SupportAtos.Application.Tests.Fakes;
using SupportAtos.Application.UseCases;
using SupportAtos.Domain.Entities;
using SupportAtos.Domain.Enums;

namespace SupportAtos.Application.Tests.Anexos;

public class BaixarAnexoUseCaseTests
{
    private static readonly byte[] Conteudo = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x01];

    private sealed class Contexto
    {
        public required BaixarAnexoUseCase UseCase { get; init; }
        public required Anexo Anexo { get; init; }
        public required Chamado Chamado { get; init; }
        public required FakeArmazenamentoArquivos Armazenamento { get; init; }
    }

    private static Contexto CriarContexto(
        PapelUsuario papel,
        int grupoChamado = 1,
        int grupoUsuario = 1,
        TipoInteracao tipoInteracao = TipoInteracao.Publica)
    {
        var sla = SlaCategoria.Criar("Portal", "Login", Prioridade.Alta, 1, 4);
        var chamado = Chamado.Criar("SA-000000002", 10, grupoChamado, sla, "Portal", "Login", "Título");
        chamado.SetIdForTest(100);
        if (papel == PapelUsuario.Agente)
        {
            chamado.AtribuirAgente(10, DateTime.UtcNow);
        }
        var interacao = chamado.AdicionarInteracao(10, tipoInteracao, "Mensagem", DateTime.UtcNow, respostaPublicaEquipeSla: false);
        interacao.SetIdForTest(200);

        var anexo = Anexo.Criar(interacao, "arquivo.png", "2026/01/chave", Conteudo.Length, "image/png", new string('a', 64), DateTime.UtcNow);
        anexo.SetIdForTest(300);
        anexo.SetForTest("Interacao", interacao);

        var chamados = new FakeChamadoRepository();
        chamados.AddAsync(chamado).GetAwaiter().GetResult();
        var anexos = new FakeAnexoRepository();
        anexos.AddEmLoteAsync([anexo]).GetAwaiter().GetResult();
        var armazenamento = new FakeArmazenamentoArquivos();
        armazenamento.SalvarAsync(new MemoryStream(Conteudo), "2026/01/chave").GetAwaiter().GetResult();
        var usuario = new PortalUserContext(
            10, grupoUsuario, "u", "g", "u@atos.com", "Usuário", "Grupo", papel);

        return new Contexto
        {
            UseCase = new BaixarAnexoUseCase(
                new FakeCurrentUser { Usuario = usuario }, chamados, anexos, armazenamento),
            Anexo = anexo,
            Chamado = chamado,
            Armazenamento = armazenamento
        };
    }

    [Fact]
    public async Task EquipePodeBaixarAnexoPublico()
    {
        var ctx = CriarContexto(PapelUsuario.Agente);
        var (stream, nome, mime) = await ctx.UseCase.Handle("SA-000000002", ctx.Anexo.Id);

        using var copia = new MemoryStream();
        await stream.CopyToAsync(copia);
        Assert.Equal(Conteudo, copia.ToArray());
        Assert.Equal("arquivo.png", nome);
        Assert.Equal("image/png", mime);
    }

    [Fact]
    public async Task AgenteDeOutroChamadoNaoBaixa()
    {
        var ctx = CriarContexto(PapelUsuario.Agente);
        ctx.Chamado.AtribuirAgente(999, DateTime.UtcNow);

        await Assert.ThrowsAsync<NotFoundException>(() => ctx.UseCase.Handle("SA-000000002", ctx.Anexo.Id));
    }

    [Fact]
    public async Task ClienteNaoBaixaAnexoDeNotaInterna()
    {
        var ctx = CriarContexto(PapelUsuario.Cliente, tipoInteracao: TipoInteracao.NotaInterna);
        await Assert.ThrowsAsync<NotFoundException>(() => ctx.UseCase.Handle("SA-000000002", ctx.Anexo.Id));
    }

    [Fact]
    public async Task ClienteDeOutroGrupoNaoBaixa()
    {
        var ctx = CriarContexto(PapelUsuario.Cliente, grupoUsuario: 2);
        await Assert.ThrowsAsync<NotFoundException>(() => ctx.UseCase.Handle("SA-000000002", ctx.Anexo.Id));
    }

    [Fact]
    public async Task AnexoInexistente_DeveRetornarNotFound()
    {
        var ctx = CriarContexto(PapelUsuario.Agente);
        await Assert.ThrowsAsync<NotFoundException>(() => ctx.UseCase.Handle("SA-000000002", 999));
    }
}
