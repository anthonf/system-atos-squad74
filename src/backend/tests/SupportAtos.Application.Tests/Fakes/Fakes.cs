using SupportAtos.Application.Abstractions;
using SupportAtos.Application.Ports;
using SupportAtos.Domain.Entities;
using SupportAtos.Domain.Enums;

namespace SupportAtos.Application.Tests.Fakes;

public class FakeUsuarioRepository : IUsuarioRepository
{
    private readonly List<Usuario> _usuarios = new();

    public IReadOnlyList<Usuario> Usuarios => _usuarios;

    public Task<Usuario?> GetByIdAsync(int id, CancellationToken cancellationToken = default)
        => Task.FromResult(_usuarios.FirstOrDefault(u => u.Id == id));

    public Task<Usuario?> GetComGrupoEmpresaPorIdAsync(int id, CancellationToken cancellationToken = default)
        => Task.FromResult(_usuarios.FirstOrDefault(u => u.Id == id));

    public Task<IReadOnlyList<Usuario>> ListarPorGrupoEmpresaAsync(int grupoEmpresaId, CancellationToken cancellationToken = default)
        => Task.FromResult<IReadOnlyList<Usuario>>(_usuarios.Where(u => u.GrupoEmpresaId == grupoEmpresaId).OrderBy(u => u.Nome).ToList());

    public Task<Usuario?> GetByEmailAsync(string email, CancellationToken cancellationToken = default)
        => Task.FromResult(_usuarios.FirstOrDefault(u => u.Email == email));

    public Task<Usuario?> GetByCodigoExternoAsync(string codigoExterno, CancellationToken cancellationToken = default)
        => Task.FromResult(_usuarios.FirstOrDefault(u => u.CodigoExterno == codigoExterno));

    public Task<bool> EmailExisteAsync(string email, CancellationToken cancellationToken = default)
        => Task.FromResult(_usuarios.Any(u => u.Email == email));

    public Task<IReadOnlyList<Usuario>> ListarFuncionariosAsync(CancellationToken cancellationToken = default) => Task.FromResult<IReadOnlyList<Usuario>>(_usuarios.Where(u => u.Papel is PapelUsuario.Admin or PapelUsuario.Supervisor or PapelUsuario.Agente).OrderBy(u => u.Nome).ThenBy(u => u.Id).ToList());

    public Task<IReadOnlyList<Usuario>> ListarAgentesAsync(CancellationToken cancellationToken = default)
        => Task.FromResult<IReadOnlyList<Usuario>>(_usuarios
            .Where(u => u.Papel is PapelUsuario.Agente or PapelUsuario.Supervisor or PapelUsuario.Admin)
            .OrderBy(u => u.Id)
            .ToList());

    public Task AddAsync(Usuario usuario, CancellationToken cancellationToken = default)
    {
        if (usuario.Id == 0)
        {
            usuario.SetIdForTest(_usuarios.Count + 1);
        }

        _usuarios.Add(usuario);
        return Task.CompletedTask;
    }

    public Task IncrementarTentativasFalhasAsync(int usuarioId, CancellationToken cancellationToken = default)
    {
        var usuario = _usuarios.FirstOrDefault(u => u.Id == usuarioId);
        if (usuario is not null && usuario.Credencial is not null)
        {
            usuario.Credencial.RegistrarFalha();
        }

        return Task.CompletedTask;
    }

    public Task IncrementarTentativasEFalharSeLimiteAsync(int usuarioId, int maxTentativas, int bloqueioMinutos, CancellationToken cancellationToken = default)
    {
        var usuario = _usuarios.FirstOrDefault(u => u.Id == usuarioId);
        if (usuario is not null && usuario.Credencial is not null)
        {
            usuario.Credencial.RegistrarFalha();

            if (usuario.Credencial.TentativasFalhas >= maxTentativas)
            {
                usuario.Credencial.Bloquear(DateTime.UtcNow.AddMinutes(bloqueioMinutos));
            }
        }

        return Task.CompletedTask;
    }
}

public class FakeGrupoEmpresaRepository : IGrupoEmpresaRepository
{
    private readonly List<GrupoEmpresa> _grupos = new() { GrupoEmpresa.Criar("Empresa Demo") };

    public FakeGrupoEmpresaRepository()
    {
        _grupos[0].SetIdForTest(1);
    }

    public IReadOnlyList<GrupoEmpresa> Grupos => _grupos;

    public Task<GrupoEmpresa?> GetByIdAsync(int id, CancellationToken cancellationToken = default)
        => Task.FromResult(_grupos.FirstOrDefault(g => g.Id == id));

    public Task<GrupoEmpresa?> GetByCodigoExternoAsync(string codigoExterno, CancellationToken cancellationToken = default)
        => Task.FromResult(_grupos.FirstOrDefault(g => g.CodigoExterno == codigoExterno));

    public Task AddAsync(GrupoEmpresa grupoEmpresa, CancellationToken cancellationToken = default)
    {
        if (grupoEmpresa.Id == 0)
        {
            grupoEmpresa.SetIdForTest(_grupos.Count + 1);
        }

        _grupos.Add(grupoEmpresa);
        return Task.CompletedTask;
    }
}

public class FakeProvisionamentoAuditRepository : IProvisionamentoAuditRepository
{
    private readonly List<ProvisionamentoAudit> _auditorias = new();

    public IReadOnlyList<ProvisionamentoAudit> Auditorias => _auditorias;

    public Task AddAsync(ProvisionamentoAudit auditoria, CancellationToken cancellationToken = default)
    {
        _auditorias.Add(auditoria);
        return Task.CompletedTask;
    }
}

public class FakeUniqueConstraintViolationDetector : IUniqueConstraintViolationDetector
{
    private readonly Func<Exception, bool> _quandoForViolacao;

    public FakeUniqueConstraintViolationDetector(Func<Exception, bool>? quandoForViolacao = null)
    {
        _quandoForViolacao = quandoForViolacao ?? (_ => false);
    }

    public bool IsUniqueViolation(Exception exception) => _quandoForViolacao(exception);
}

public class FakeSlaCategoriaRepository : ISlaCategoriaRepository
{
    private readonly List<SlaCategoria> _slas = new()
    {
        SlaCategoria.Criar("Portal", "Login", Domain.Enums.Prioridade.Alta, 1, 4)
    };

    public Task<SlaCategoria?> GetByProdutoECategoriaAsync(string produto, string categoria, CancellationToken cancellationToken = default)
        => Task.FromResult(_slas.FirstOrDefault(s => s.Produto == produto && s.Categoria == categoria));

    public Task<IReadOnlyList<SlaCategoria>> ListarAtivasAsync(CancellationToken cancellationToken = default)
        => Task.FromResult<IReadOnlyList<SlaCategoria>>(_slas.Where(s => s.Ativo).ToList());
}

public class FakeChamadoRepository : IChamadoRepository
{
    public Task<IAtualizacaoChamado> BloquearAtualizacaoAsync(string codigoPublico, CancellationToken cancellationToken = default)
        => Task.FromResult<IAtualizacaoChamado>(new AtualizacaoFake());
    private sealed class AtualizacaoFake : IAtualizacaoChamado
    {
        public Task ConfirmarAsync(CancellationToken cancellationToken = default) => Task.CompletedTask;
        public ValueTask DisposeAsync() => ValueTask.CompletedTask;
    }
    public Task<IReadOnlyDictionary<int, DTOs.EvidenciasSla>> ObterEvidenciasSlaAsync(
        IReadOnlyCollection<int> chamadoIds, CancellationToken cancellationToken = default)
        => Task.FromResult<IReadOnlyDictionary<int, DTOs.EvidenciasSla>>(_chamados.Where(c => chamadoIds.Contains(c.Id))
            .ToDictionary(c => c.Id, DTOs.EvidenciasSla.DeChamado));

    private readonly List<Chamado> _chamados = new();

    public IReadOnlyList<Chamado> Chamados => _chamados;

    public Task<Chamado?> GetByIdAsync(int id, CancellationToken cancellationToken = default)
        => Task.FromResult(_chamados.FirstOrDefault(c => c.Id == id));

    public Task<Chamado?> GetByCodigoPublicoAsync(string codigoPublico, CancellationToken cancellationToken = default)
        => Task.FromResult(_chamados.FirstOrDefault(c => c.CodigoPublico == codigoPublico));

    public Task<Chamado?> GetByCodigoPublicoComHistoricoAsync(string codigoPublico, CancellationToken cancellationToken = default)
        => Task.FromResult(_chamados.FirstOrDefault(c => c.CodigoPublico == codigoPublico));

    public Task<bool> CodigoPublicoExisteAsync(string codigoPublico, CancellationToken cancellationToken = default)
        => Task.FromResult(_chamados.Any(c => c.CodigoPublico == codigoPublico));

    public Task<IReadOnlyList<Chamado>> ListarFilaAsync(DTOs.FilaChamadosQuery filtro, CancellationToken cancellationToken = default)
    {
        var query = _chamados.AsQueryable();

        if (filtro.Status.HasValue)
        {
            query = query.Where(c => c.Status == filtro.Status.Value);
        }

        if (!string.IsNullOrWhiteSpace(filtro.Categoria))
        {
            query = query.Where(c => c.Categoria == filtro.Categoria);
        }

        if (!string.IsNullOrWhiteSpace(filtro.Produto))
        {
            query = query.Where(c => c.Produto == filtro.Produto);
        }

        if (filtro.AgenteId.HasValue)
        {
            query = query.Where(c => c.AgenteId == filtro.AgenteId.Value);
        }

        if (filtro.GrupoEmpresaId.HasValue)
        {
            query = query.Where(c => c.GrupoEmpresaId == filtro.GrupoEmpresaId.Value);
        }

        if (filtro.SemAgente == true)
        {
            query = query.Where(c => c.AgenteId == null);
        }

        return Task.FromResult<IReadOnlyList<Chamado>>(query.OrderBy(c => c.CriadoEm).ToList());
    }

    public Task<int> ContarAbertosPorAgenteAsync(int agenteId, CancellationToken cancellationToken = default)
        => Task.FromResult(_chamados.Count(c =>
            c.AgenteId == agenteId && (c.Status == StatusChamado.Aberto || c.Status == StatusChamado.EmAndamento)));

    public Task AddAsync(Chamado chamado, CancellationToken cancellationToken = default)
    {
        _chamados.Add(chamado);
        return Task.CompletedTask;
    }
}

public class FakeArmazenamentoArquivos : IArmazenamentoArquivos
{
    private readonly Dictionary<string, byte[]> _arquivos = new();

    public IReadOnlyDictionary<string, byte[]> Arquivos => _arquivos;

    public Task SalvarAsync(Stream conteudo, string chave, CancellationToken cancellationToken = default)
    {
        using var copia = new MemoryStream();
        conteudo.CopyTo(copia);
        _arquivos[chave] = copia.ToArray();
        return Task.CompletedTask;
    }

    public Task<Stream> AbrirLeituraAsync(string chave, CancellationToken cancellationToken = default)
        => Task.FromResult<Stream>(new MemoryStream(_arquivos[chave]));

    public Task ExcluirAsync(string chave, CancellationToken cancellationToken = default)
    {
        _arquivos.Remove(chave);
        return Task.CompletedTask;
    }
}

public class FakeAnexoRepository : IAnexoRepository
{
    private readonly List<Anexo> _anexos = new();

    public IReadOnlyList<Anexo> Anexos => _anexos;

    public Task AddEmLoteAsync(IEnumerable<Anexo> anexos, CancellationToken cancellationToken = default)
    {
        foreach (var anexo in anexos)
        {
            if (anexo.Id == 0)
            {
                anexo.SetIdForTest(_anexos.Count + 1);
            }

            _anexos.Add(anexo);
        }

        return Task.CompletedTask;
    }

    public Task<Anexo?> ObterAsync(int id, int chamadoId, CancellationToken cancellationToken = default)
        => Task.FromResult(_anexos.FirstOrDefault(a => a.Id == id && a.ChamadoId == chamadoId));

    public Task<int> ContarPorChamadoAsync(int chamadoId, CancellationToken cancellationToken = default)
        => Task.FromResult(_anexos.Count(a => a.ChamadoId == chamadoId));

    public Task<long> SomarBytesPorChamadoAsync(int chamadoId, CancellationToken cancellationToken = default)
        => Task.FromResult(_anexos.Where(a => a.ChamadoId == chamadoId).Sum(a => (long)a.TamanhoBytes));
}

public class FakeLogAuditoriaRepository : ILogAuditoriaRepository
{
    private readonly List<LogAuditoria> _logs = new();

    public IReadOnlyList<LogAuditoria> Logs => _logs;

    public Task AddAsync(LogAuditoria log, CancellationToken cancellationToken = default)
    {
        if (log.Id == 0)
        {
            log.SetIdForTest(_logs.Count + 1);
        }

        _logs.Add(log);
        return Task.CompletedTask;
    }
}

public class FakeAntivirusScanner : IAntivirusScanner
{
    private readonly Func<Stream, CancellationToken, Task>? _acao;

    public FakeAntivirusScanner(Func<Stream, CancellationToken, Task>? acao = null)
    {
        _acao = acao;
    }

    public int Chamadas { get; private set; }

    public Task EscanearAsync(Stream conteudo, CancellationToken cancellationToken = default)
    {
        Chamadas++;
        return _acao?.Invoke(conteudo, cancellationToken) ?? Task.CompletedTask;
    }
}

public class FakeAnexosUnitOfWork : IUnitOfWork
{
    public Func<CancellationToken, Task>? AoSalvar { get; set; }

    public async Task<int> SaveChangesAsync(CancellationToken cancellationToken = default)
    {
        if (AoSalvar is not null)
        {
            await AoSalvar(cancellationToken);
        }

        return 1;
    }
}

public class FakeCurrentUser : ICurrentUser
{
    public static readonly PortalUserContext ContextoPadrao = new(
        UsuarioIdInterno: 1,
        GrupoEmpresaIdInterno: 1,
        CodigoExternoUsuario: "portal-1",
        CodigoExternoGrupo: "grupo-1",
        Email: "usuario@atos.com",
        Nome: "Usuário Demo",
        NomeGrupo: "Grupo Demo",
        Papel: PapelUsuario.Agente);

    public PortalUserContext Usuario { get; init; } = ContextoPadrao;

    public bool IsAutenticado => true;

    public PortalUserContext UsuarioAtual => Usuario;
}

public static class TestExtensions
{
    public static void SetIdForTest<T>(this T entity, int id)
        where T : class
    {
        var property = typeof(T).GetProperty("Id");
        property!.SetValue(entity, id);
    }

    public static void SetForTest<T>(this T entity, string propertyName, object? value)
        where T : class
    {
        typeof(T).GetProperty(propertyName)!.SetValue(entity, value);
    }
}

public sealed class FakeDistribuicaoRepository(IChamadoRepository chamados) : IDistribuicaoRepository
{
    public async Task<Chamado?> ExecutarAsync(string codigo, Func<Chamado, Task> aplicar, CancellationToken ct)
    {
        var c = await chamados.GetByCodigoPublicoAsync(codigo, ct);
        if (c is not null) await aplicar(c);
        return c;
    }
    public Func<int, IReadOnlyList<int>> Exclusoes { get; set; } = _ => Array.Empty<int>();
    public Task<IReadOnlyList<int>> ExcluidosAsync(int chamadoId, CancellationToken ct) => Task.FromResult(Exclusoes(chamadoId));
    public Task<IReadOnlyList<string>> PendentesAsync(int depoisId, int tamanho, CancellationToken ct) => throw new NotSupportedException();
    public Task<IReadOnlyList<int>> EspecialidadesAsync(int usuarioId, CancellationToken ct) => throw new NotSupportedException();
    public Task ConfigurarEspecialidadesAsync(int usuarioId, IReadOnlyCollection<int> categorias, CancellationToken ct) => throw new NotSupportedException();
}
