using SupportAtos.Application.Abstractions;
using SupportAtos.Application.DTOs;
using SupportAtos.Application.Exceptions;
using SupportAtos.Application.Ports;
using SupportAtos.Application.UseCases;
using SupportAtos.Domain.Entities;
using SupportAtos.Domain.Enums;
using SupportAtos.Domain.Exceptions;

namespace SupportAtos.Application.Tests;

public class ConfigurarSlaUseCaseTests
{
    [Theory]
    [InlineData(PapelUsuario.Cliente)]
    [InlineData(PapelUsuario.Agente)]
    [InlineData(PapelUsuario.Supervisor)]
    public async Task ImpedeAcessoDiretoAoCasoDeUso(PapelUsuario papel)
    {
        var repository = new Repository(); var useCase = new ConfigurarSlaUseCase(repository, new User(papel));
        await Assert.ThrowsAsync<ForbiddenException>(() => useCase.Listar(default));
        await Assert.ThrowsAsync<ForbiddenException>(() => useCase.Salvar(null, Input(), default));
        Assert.Null(repository.Saved);
    }
    [Fact]
    public async Task Admin_NormalizaTextoEPreservaVersao()
    {
        var repository = new Repository(); var useCase = new ConfigurarSlaUseCase(repository, new User(PapelUsuario.Admin));
        await useCase.Salvar(5, Input() with { Produto = " Portal ", Categoria = " Acesso ", Versao = 7 }, default);
        Assert.Equal("Portal", repository.Saved!.Produto); Assert.Equal("Acesso", repository.Saved.Categoria);
        Assert.Equal(7, repository.Saved.Versao); Assert.Equal(10, repository.UsuarioId);
    }
    [Theory]
    [InlineData(0, 60)]
    [InlineData(-1, 60)]
    [InlineData(30, 29)]
    public async Task ValidaPrazosNaAplicacaoENoDominio(int resposta, int resolucao)
    {
        var repository = new Repository(); var useCase = new ConfigurarSlaUseCase(repository, new User(PapelUsuario.Admin));
        await Assert.ThrowsAsync<ValidationException>(() => useCase.Salvar(null, Input() with { TempoResposta = resposta, TempoResolucao = resolucao }, default));
        Assert.Throws<DomainException>(() => SlaCategoria.Criar("P", "C", Prioridade.Media, resposta, resolucao));
        Assert.Null(repository.Saved);
    }
    [Fact]
    public async Task RejeitaPrioridadeInexistenteETextoVazio()
    {
        var useCase = new ConfigurarSlaUseCase(new Repository(), new User(PapelUsuario.Admin));
        await Assert.ThrowsAsync<ValidationException>(() => useCase.Salvar(null, Input() with { Prioridade = (Prioridade)99 }, default));
        await Assert.ThrowsAsync<ValidationException>(() => useCase.Salvar(null, Input() with { Categoria = " " }, default));
        Assert.Throws<DomainException>(() => SlaCategoria.Criar("P", "C", (Prioridade)99, 1, 2));
    }
    private static SalvarConfiguracaoSlaInput Input() => new("P", "C", Prioridade.Media, 30, 60);
    private sealed class User(PapelUsuario papel) : ICurrentUser
    {
        public bool IsAutenticado => true;
        public PortalUserContext UsuarioAtual => new(10, null, "", "", "admin@teste.invalid", "Admin", "", papel);
    }
    private sealed class Repository : IConfiguracaoSlaRepository
    {
        public SalvarConfiguracaoSlaInput? Saved { get; private set; }
        public int UsuarioId { get; private set; }
        public Task<IReadOnlyList<ConfiguracaoSlaDto>> ListarAsync(CancellationToken ct) => Task.FromResult<IReadOnlyList<ConfiguracaoSlaDto>>([]);
        public Task<ConfiguracaoSlaDto> SalvarAsync(int? id, SalvarConfiguracaoSlaInput input, int usuarioId, CancellationToken ct)
        {
            Saved = input; UsuarioId = usuarioId;
            return Task.FromResult(new ConfiguracaoSlaDto(id ?? 1, input.Produto, input.Categoria, input.Prioridade, input.TempoResposta, input.TempoResolucao, input.Ativo, 1));
        }
    }
}
