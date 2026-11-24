using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using SupportAtos.Domain.Entities;

namespace SupportAtos.Infrastructure.Persistence.Configurations;

public sealed class AlertaSlaConfiguration : IEntityTypeConfiguration<AlertaSla>
{
    public void Configure(EntityTypeBuilder<AlertaSla> builder)
    {
        builder.ToTable("alerta_sla", t =>
        {
            t.HasCheckConstraint("ck_alerta_sla_dimensao", "dimensao IN ('Resposta', 'Resolucao')");
            t.HasCheckConstraint("ck_alerta_sla_nivel", "nivel IN ('Preventivo', 'Estouro')");
        });
        builder.HasKey(a => a.Id);
        builder.Property(a => a.Id).HasColumnName("id").ValueGeneratedNever();
        builder.Property(a => a.ChamadoId).HasColumnName("chamado_id");
        builder.Property(a => a.Dimensao).HasColumnName("dimensao").HasConversion<string>().HasMaxLength(20);
        builder.Property(a => a.Nivel).HasColumnName("nivel").HasConversion<string>().HasMaxLength(20);
        builder.Property(a => a.Prazo).HasColumnName("prazo").HasColumnType("timestamp");
        builder.Property(a => a.AvaliadoEm).HasColumnName("avaliado_em").HasColumnType("timestamp");
        builder.HasIndex(a => new { a.ChamadoId, a.Dimensao, a.Nivel }).IsUnique();
        builder.HasOne<Chamado>().WithMany().HasForeignKey(a => a.ChamadoId).OnDelete(DeleteBehavior.NoAction);
        builder.HasMany(a => a.Entregas).WithOne().HasForeignKey(e => e.AlertaSlaId).OnDelete(DeleteBehavior.NoAction);
    }
}
