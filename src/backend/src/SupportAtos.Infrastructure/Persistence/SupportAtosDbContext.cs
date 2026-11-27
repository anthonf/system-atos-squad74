using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;
using SupportAtos.Domain.Entities;

namespace SupportAtos.Infrastructure.Persistence;

public class SupportAtosDbContext : DbContext
{
    private static readonly ValueConverter<DateTime, DateTime> TimestampSemFusoConverter = new(
        v => v.Kind == DateTimeKind.Utc ? DateTime.SpecifyKind(v, DateTimeKind.Unspecified) : v,
        v => DateTime.SpecifyKind(v, DateTimeKind.Utc));

    private static readonly ValueConverter<DateTime?, DateTime?> TimestampNullableSemFusoConverter = new(
        v => v.HasValue && v.Value.Kind == DateTimeKind.Utc
            ? DateTime.SpecifyKind(v.Value, DateTimeKind.Unspecified)
            : v,
        v => v.HasValue ? DateTime.SpecifyKind(v.Value, DateTimeKind.Utc) : v);

    public SupportAtosDbContext(DbContextOptions<SupportAtosDbContext> options)
        : base(options)
    {
    }

    public DbSet<GrupoEmpresa> GrupoEmpresas => Set<GrupoEmpresa>();

    public DbSet<Usuario> Usuarios => Set<Usuario>();

    public DbSet<UsuarioCredencial> UsuarioCredenciais => Set<UsuarioCredencial>();

    public DbSet<SessaoAutenticacao> SessoesAutenticacao => Set<SessaoAutenticacao>();

    public DbSet<SlaCategoria> SlaCategorias => Set<SlaCategoria>();

    public DbSet<Chamado> Chamados => Set<Chamado>();

    public DbSet<AlertaSla> AlertasSla => Set<AlertaSla>();

    public DbSet<EntregaAlertaSla> EntregasAlertaSla => Set<EntregaAlertaSla>();

    public DbSet<Interacao> Interacoes => Set<Interacao>();

    public DbSet<Anexo> Anexos => Set<Anexo>();

    public DbSet<LogAuditoria> LogsAuditoria => Set<LogAuditoria>();

    public DbSet<ProvisionamentoAudit> ProvisionamentoAudits => Set<ProvisionamentoAudit>();

    public override async Task<int> SaveChangesAsync(CancellationToken cancellationToken = default)
    {
        ChangeTracker.DetectChanges();
        var alterados = ChangeTracker.Entries<Chamado>().Where(e => e.State == EntityState.Modified && e.Property(c => c.VersaoAtribuicao).IsModified).ToList();
        foreach (var entrada in alterados)
        {
            var chamado = entrada.Entity;
            var pedidos = await Set<SolicitacaoDesatribuicao>().Where(p => p.ChamadoId == chamado.Id && p.Estado == EstadoDesatribuicao.Pendente).ToListAsync(cancellationToken);
            foreach (var pedido in pedidos)
            {
                // Uma decisão aceita já rastreada nesta transação não deve ser cancelada.
                if (pedido.Estado != EstadoDesatribuicao.Pendente) continue;
                var executor = chamado.LogsAuditoria.LastOrDefault(l => l.Acao == "AgenteAtribuido" || l.Acao == "StatusAlterado")?.UsuarioId;
                pedido.Cancelar(executor);
                LogsAuditoria.Add(LogAuditoria.Registrar(chamado.Id, executor, "DesatribuicaoCancelada", "solicitacao_desatribuicao", valorNovo: System.Text.Json.JsonSerializer.Serialize(pedido)));
                Add(new NotificacaoDesatribuicao(pedido.SolicitanteId, chamado.CodigoPublico, "Cancelada", pedido.Id + ":cancelada"));
            }
        }
        return await base.SaveChangesAsync(cancellationToken);
    }

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.ApplyConfigurationsFromAssembly(typeof(SupportAtosDbContext).Assembly);

        foreach (var entityType in modelBuilder.Model.GetEntityTypes())
        {
            foreach (var property in entityType.GetProperties())
            {
                if (property.ClrType == typeof(DateTime))
                {
                    property.SetValueConverter(TimestampSemFusoConverter);
                }
                else if (property.ClrType == typeof(DateTime?))
                {
                    property.SetValueConverter(TimestampNullableSemFusoConverter);
                }
            }
        }
    }
}
