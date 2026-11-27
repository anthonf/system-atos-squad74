using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using SupportAtos.Domain.Entities;
namespace SupportAtos.Infrastructure.Persistence.Configurations;
public class DesatribuicaoConfiguration : IEntityTypeConfiguration<SolicitacaoDesatribuicao>, IEntityTypeConfiguration<NotificacaoDesatribuicao>
{
    public void Configure(EntityTypeBuilder<SolicitacaoDesatribuicao> b)
    {
        b.Property(p => p.CriadoEm).HasColumnType("timestamp");
        b.Property(p => p.DecididoEm).HasColumnType("timestamp");
        b.Ignore(p => p.SolicitanteNome); b.Ignore(p => p.DecisorNome);
        b.ToTable("solicitacao_desatribuicao"); b.HasKey(p => p.Id);
        b.Property(p => p.Estado).HasConversion<string>().HasMaxLength(20);
        b.Property(p => p.Justificativa).HasMaxLength(2000).IsRequired();
        b.Property(p => p.CodigoPublico).HasMaxLength(20).IsRequired();
        b.HasIndex(p => p.ChamadoId).IsUnique().HasFilter("\"Estado\" = 'Pendente'");
        b.HasIndex(p => new { p.ChamadoId, p.Estado });
        b.HasOne<Chamado>().WithMany().HasForeignKey(p => p.ChamadoId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne<Usuario>().WithMany().HasForeignKey(p => p.SolicitanteId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne<Usuario>().WithMany().HasForeignKey(p => p.DecisorId).OnDelete(DeleteBehavior.Restrict);
    }
    public void Configure(EntityTypeBuilder<NotificacaoDesatribuicao> b)
    {
        b.Property(n => n.CriadoEm).HasColumnType("timestamp");
        b.Property(n => n.LidaEm).HasColumnType("timestamp");
        b.ToTable("notificacao_desatribuicao"); b.HasKey(n => n.Id);
        b.Property(n => n.CodigoPublico).HasMaxLength(20).IsRequired();
        b.Property(n => n.Evento).HasMaxLength(20).IsRequired();
        b.Property(n => n.Chave).HasMaxLength(100).IsRequired();
        b.HasIndex(n => new { n.UsuarioId, n.Chave }).IsUnique();
        b.HasOne<Usuario>().WithMany().HasForeignKey(n => n.UsuarioId).OnDelete(DeleteBehavior.Restrict);
    }
}
