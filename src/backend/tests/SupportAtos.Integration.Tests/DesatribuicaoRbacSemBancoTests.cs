using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Reflection;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using SupportAtos.Application.Ports;
using SupportAtos.Domain.Entities;
using SupportAtos.Domain.Enums;
using SupportAtos.Infrastructure.Persistence;
namespace SupportAtos.Integration.Tests;

public class DesatribuicaoRbacSemBancoTests
{
    public class PedidosProxy : DispatchProxy
    {
        protected override object? Invoke(MethodInfo? m, object?[]? args)
            => m!.Name == "ListarAsync" ? Task.FromResult<IReadOnlyList<SolicitacaoDesatribuicao>>([]) : throw new InvalidOperationException("Consulta inesperada: " + m.Name);
    }
    [Theory]
    [InlineData("Agente", "PATCH", "/api/chamados/SA-1/atribuir", 403)]
    [InlineData("Agente", "GET", "/api/usuarios/agentes", 403)]
    [InlineData("Agente", "GET", "/api/usuarios/2", 403)]
    [InlineData("Agente", "GET", "/api/usuarios?grupoEmpresaId=1", 403)]
    [InlineData("Agente", "PUT", "/api/desatribuicoes/11111111-1111-1111-1111-111111111111/decisao", 403)]
    [InlineData("Supervisor", "GET", "/api/usuarios/funcionarios", 403)]
    [InlineData("Supervisor", "GET", "/api/sla-categorias/configuracoes", 403)]
    [InlineData("Agente", "GET", "/api/desatribuicoes", 200)]
    [InlineData("Supervisor", "GET", "/api/desatribuicoes", 200)]
    [InlineData("Admin", "GET", "/api/desatribuicoes", 200)]
    [InlineData("portal", "GET", "/api/desatribuicoes", 401)]
    [InlineData("automacao", "GET", "/api/desatribuicoes", 401)]
    public async Task RbacHttp_SemBanco(string papel, string method, string path, int esperado)
    {
        var usuarios = DispatchProxy.Create<IUsuarioRepository, FuncionariosListagemSemBancoTests.Repo>();
        var interno = Enum.TryParse<PapelUsuario>(papel, out var cargo);
        ((FuncionariosListagemSemBancoTests.Repo)usuarios).Papel = interno ? cargo : PapelUsuario.Admin;
        using var factory = new WebApplicationFactory<Program>().WithWebHostBuilder(builder => {
            builder.UseEnvironment("Testing");
            builder.UseSetting("ConnectionStrings:DefaultConnection", "Host=127.0.0.1;Port=1;Database=never_used;Username=synthetic;Password=synthetic");
            builder.UseSetting("Sso:Issuer", TestTokenFactory.Issuer); builder.UseSetting("Sso:Audience", TestTokenFactory.Audience);
            builder.UseSetting("Sso:PublicKeyPem", TestTokenFactory.ChavePublicaPem);
            builder.UseSetting("Auth:Issuer", TestTokenFactory.Issuer); builder.UseSetting("Auth:Audience", TestTokenFactory.Audience);
            builder.UseSetting("Auth:PrivateKeyPem", TestTokenFactory.ChavePrivadaPem);
            builder.UseSetting("ApiKeys:Portal:PrimaryHash", TestTokenFactory.PortalApiKeyHash);
            builder.UseSetting("ApiKeys:Automacao:PrimaryHash", TestTokenFactory.AutomacaoApiKeyHash);
            builder.ConfigureServices(s => {
                s.RemoveAll<IUsuarioRepository>(); s.AddSingleton(usuarios);
                s.RemoveAll<IDesatribuicaoRepository>(); s.AddSingleton(DispatchProxy.Create<IDesatribuicaoRepository, PedidosProxy>());
            });
        });
        using var client = factory.CreateClient(new WebApplicationFactoryClientOptions { BaseAddress = new Uri("https://localhost") });
        if (interno) client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", factory.Services.GetRequiredService<ITokenGerador>().GerarToken(1, "interno@test.invalid", "Interno", cargo, null));
        else client.DefaultRequestHeaders.Add("X-Api-Key", papel == "portal" ? TestTokenFactory.PortalApiKey : TestTokenFactory.AutomacaoApiKey);
        using var req = new HttpRequestMessage(new HttpMethod(method), path);
        if (method != "GET") req.Content = JsonContent.Create(new { agenteId = 1, aceitar = true });
        using var response = await client.SendAsync(req); Assert.Equal(esperado, (int)response.StatusCode);
    }
    [Fact]
    public void Modelo_PendenteUnica_NotificacaoUnica_EFksRestritas()
    {
        using var db = new SupportAtosDbContext(new DbContextOptionsBuilder<SupportAtosDbContext>().UseNpgsql("Host=127.0.0.1;Database=never_used;Username=synthetic;Password=synthetic").Options);
        var pedido = db.Model.FindEntityType(typeof(SolicitacaoDesatribuicao))!;
        Assert.Contains(pedido.GetIndexes(), i => i.IsUnique && i.GetFilter() == "\"Estado\" = 'Pendente'");
        Assert.All(pedido.GetForeignKeys(), fk => Assert.Equal(DeleteBehavior.Restrict, fk.DeleteBehavior));
        Assert.Equal("timestamp", pedido.FindProperty("CriadoEm")!.GetColumnType());
        var aviso = db.Model.FindEntityType(typeof(NotificacaoDesatribuicao))!;
        Assert.Contains(aviso.GetIndexes(), i => i.IsUnique && i.Properties.Select(p => p.Name).SequenceEqual(new[] { "UsuarioId", "Chave" }));
    }
}
