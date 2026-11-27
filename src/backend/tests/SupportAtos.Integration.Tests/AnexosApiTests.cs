using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;

namespace SupportAtos.Integration.Tests;

public class AnexosApiTests : IClassFixture<TestWebAppFactory>
{
    private static readonly byte[] Png = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x01, 0x02, 0x03];

    private readonly HttpClient _cliente;

    public AnexosApiTests(TestWebAppFactory fabrica)
    {
        _cliente = fabrica.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });
    }

    private static string NovoId(string prefixo) => $"{prefixo}-{Guid.NewGuid():N}";

    private static async Task<(string CodigoPublico, string UsuarioId, string GrupoId)> CriarChamadoAsync(HttpClient cliente)
    {
        var usuarioId = NovoId("cliente-anexo");
        var grupoId = NovoId("grupo-anexo");
        var corpo = new Dictionary<string, object?>
        {
            ["usuario"] = new Dictionary<string, object?>
            {
                ["id"] = usuarioId,
                ["nome"] = "Cliente Anexo",
                ["email"] = $"{usuarioId}@atos.com"
            },
            ["grupoEmpresa"] = new Dictionary<string, object?>
            {
                ["id"] = grupoId,
                ["nome"] = "Grupo Anexo"
            },
            ["produto"] = "Portal",
            ["categoria"] = "Login",
            ["titulo"] = "Chamado com anexos",
            ["mensagemInicial"] = "Mensagem inicial."
        };

        var requisicao = new HttpRequestMessage(HttpMethod.Post, "/api/chamados")
        {
            Content = JsonContent.Create(corpo)
        };
        requisicao.Headers.Add("X-Api-Key", TestTokenFactory.PortalApiKey);
        using var criado = await cliente.SendAsync(requisicao);
        Assert.Equal(HttpStatusCode.Created, criado.StatusCode);
        var json = await criado.Content.ReadFromJsonAsync<JsonElement>();
        return (json.GetProperty("codigoPublico").GetString()!, usuarioId, grupoId);
    }

    private static MultipartFormDataContent Multipart(
        byte[] conteudo,
        string nomeArquivo = "relatorio.png",
        string contentType = "image/png",
        int? interacaoId = null)
    {
        var form = new MultipartFormDataContent();
        var arquivo = new ByteArrayContent(conteudo);
        arquivo.Headers.ContentType = new MediaTypeHeaderValue(contentType);
        form.Add(arquivo, "arquivos", nomeArquivo);
        if (interacaoId.HasValue)
        {
            form.Add(new StringContent(interacaoId.Value.ToString()), "interacaoId");
        }

        return form;
    }

    private static HttpRequestMessage PostAnexo(string codigoPublico, HttpContent conteudo)
        => new(HttpMethod.Post, $"/api/chamados/{codigoPublico}/anexos") { Content = conteudo };

    private static HttpRequestMessage GetAnexo(string codigoPublico, int anexoId)
        => new(HttpMethod.Get, $"/api/chamados/{codigoPublico}/anexos/{anexoId}");

    private static void AutenticarCliente(HttpRequestMessage requisicao, string usuarioId, string grupoId)
    {
        requisicao.Headers.Add("X-Api-Key", TestTokenFactory.PortalApiKey);
        requisicao.Headers.Add("X-Portal-User-Id", usuarioId);
        requisicao.Headers.Add("X-Portal-Group-Id", grupoId);
    }

    // Supervisor enxerga a fila completa; os testes abaixo exercitam anexos da equipe,
    // sem depender da atribuição específica do chamado a um agente.
    private static string TokenEquipe() => TestTokenFactory.CriarToken(
        NovoId("equipe-anexo"), $"equipe-{Guid.NewGuid():N}@atos.com", "Equipe Anexo",
        NovoId("grupo-equipe-anexo"), "Grupo Equipe", "supervisor");

    [Fact]
    public async Task UploadEDownload_ClientePortal_DevemFuncionar()
    {
        var (codigoPublico, usuarioId, grupoId) = await CriarChamadoAsync(_cliente);

        using var upload = PostAnexo(codigoPublico, Multipart(Png));
        AutenticarCliente(upload, usuarioId, grupoId);
        using var respostaUpload = await _cliente.SendAsync(upload);
        Assert.Equal(HttpStatusCode.Created, respostaUpload.StatusCode);

        var anexos = await respostaUpload.Content.ReadFromJsonAsync<JsonElement>();
        var anexo = anexos[0];
        var anexoId = anexo.GetProperty("id").GetInt32();
        Assert.Equal("relatorio.png", anexo.GetProperty("nomeArquivo").GetString());
        Assert.Equal("image/png", anexo.GetProperty("tipoMime").GetString());
        Assert.Equal(Png.Length, anexo.GetProperty("tamanhoBytes").GetInt32());
        Assert.False(anexo.TryGetProperty("caminhoArmazenamento", out _));

        using var download = GetAnexo(codigoPublico, anexoId);
        AutenticarCliente(download, usuarioId, grupoId);
        using var respostaDownload = await _cliente.SendAsync(download);
        Assert.Equal(HttpStatusCode.OK, respostaDownload.StatusCode);
        Assert.Equal("image/png", respostaDownload.Content.Headers.ContentType?.MediaType);
        var cacheControl = respostaDownload.Headers.CacheControl?.ToString() ?? string.Empty;
        Assert.Contains("private", cacheControl);
        Assert.Contains("no-store", cacheControl);
        Assert.Equal(Png, await respostaDownload.Content.ReadAsByteArrayAsync());
    }

    [Fact]
    public async Task Upload_EquipeComBearer_DeveRetornar201()
    {
        var (codigoPublico, _, _) = await CriarChamadoAsync(_cliente);
        using var upload = PostAnexo(codigoPublico, Multipart(Png));
        upload.Headers.Authorization = new AuthenticationHeaderValue("Bearer", TokenEquipe());

        using var resposta = await _cliente.SendAsync(upload);
        Assert.Equal(HttpStatusCode.Created, resposta.StatusCode);
    }

    [Fact]
    public async Task Upload_SemAutenticacao_DeveRetornar401()
    {
        var (codigoPublico, _, _) = await CriarChamadoAsync(_cliente);
        using var resposta = await _cliente.SendAsync(PostAnexo(codigoPublico, Multipart(Png)));
        Assert.Equal(HttpStatusCode.Unauthorized, resposta.StatusCode);
    }

    [Fact]
    public async Task Upload_ExtensaoNaoPermitida_DeveRetornar415()
    {
        var (codigoPublico, usuarioId, grupoId) = await CriarChamadoAsync(_cliente);
        using var upload = PostAnexo(codigoPublico,
            Multipart(Png, nomeArquivo: "script.exe", contentType: "application/octet-stream"));
        AutenticarCliente(upload, usuarioId, grupoId);

        using var resposta = await _cliente.SendAsync(upload);
        Assert.Equal(HttpStatusCode.UnsupportedMediaType, resposta.StatusCode);
    }

    [Fact]
    public async Task Download_ClienteDeOutroGrupo_DeveRetornar404()
    {
        var (codigoPublico, usuarioId, grupoId) = await CriarChamadoAsync(_cliente);
        using var upload = PostAnexo(codigoPublico, Multipart(Png));
        AutenticarCliente(upload, usuarioId, grupoId);
        using var respostaUpload = await _cliente.SendAsync(upload);
        var anexos = await respostaUpload.Content.ReadFromJsonAsync<JsonElement>();
        var anexoId = anexos[0].GetProperty("id").GetInt32();

        using var download = GetAnexo(codigoPublico, anexoId);
        download.Headers.Add("X-Api-Key", TestTokenFactory.PortalApiKey);
        download.Headers.Add("X-Portal-User-Id", NovoId("outro-cliente"));
        download.Headers.Add("X-Portal-Group-Id", NovoId("outro-grupo"));

        using var resposta = await _cliente.SendAsync(download);
        Assert.Equal(HttpStatusCode.NotFound, resposta.StatusCode);
    }

    [Fact]
    public async Task Download_AnexoDeNotaInterna_PorCliente_DeveRetornar404()
    {
        var (codigoPublico, usuarioId, grupoId) = await CriarChamadoAsync(_cliente);
        var tokenEquipe = TokenEquipe();

        using var nota = new HttpRequestMessage(HttpMethod.Post, $"/api/chamados/{codigoPublico}/interacoes")
        {
            Content = JsonContent.Create(new { mensagem = "Nota interna.", tipo = "NotaInterna" })
        };
        nota.Headers.Authorization = new AuthenticationHeaderValue("Bearer", tokenEquipe);
        using var respostaNota = await _cliente.SendAsync(nota);
        Assert.Equal(HttpStatusCode.Created, respostaNota.StatusCode);

        using var consulta = new HttpRequestMessage(HttpMethod.Get, $"/api/chamados/{codigoPublico}");
        consulta.Headers.Authorization = new AuthenticationHeaderValue("Bearer", tokenEquipe);
        using var respostaConsulta = await _cliente.SendAsync(consulta);
        var detalhe = await respostaConsulta.Content.ReadFromJsonAsync<JsonElement>();
        var interacoes = detalhe.GetProperty("interacoes").EnumerateArray().ToList();
        var notaId = interacoes.Single(i => i.GetProperty("mensagem").GetString() == "Nota interna.")
            .GetProperty("id").GetInt32();

        using var upload = PostAnexo(codigoPublico, Multipart(Png, interacaoId: notaId));
        upload.Headers.Authorization = new AuthenticationHeaderValue("Bearer", tokenEquipe);
        using var respostaUpload = await _cliente.SendAsync(upload);
        Assert.Equal(HttpStatusCode.Created, respostaUpload.StatusCode);
        var anexos = await respostaUpload.Content.ReadFromJsonAsync<JsonElement>();
        var anexoId = anexos[0].GetProperty("id").GetInt32();

        using var download = GetAnexo(codigoPublico, anexoId);
        AutenticarCliente(download, usuarioId, grupoId);
        using var respostaDownload = await _cliente.SendAsync(download);
        Assert.Equal(HttpStatusCode.NotFound, respostaDownload.StatusCode);
    }
}
