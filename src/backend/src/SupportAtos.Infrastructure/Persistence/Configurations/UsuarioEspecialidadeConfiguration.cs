using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using SupportAtos.Domain.Entities;

namespace SupportAtos.Infrastructure.Persistence.Configurations;

public sealed class UsuarioEspecialidadeConfiguration : IEntityTypeConfiguration<UsuarioEspecialidade>
{
    public void Configure(EntityTypeBuilder<UsuarioEspecialidade> builder)
    {
        builder.ToTable("usuario_especialidade");
        builder.HasKey(e => new { e.UsuarioId, e.SlaCategoriaId });
        builder.Property(e => e.UsuarioId).HasColumnName("usuario_id");
        builder.Property(e => e.SlaCategoriaId).HasColumnName("sla_config_id");
        builder.HasOne<Usuario>().WithMany(u => u.Especialidades).HasForeignKey(e => e.UsuarioId);
        builder.HasOne<SlaCategoria>().WithMany().HasForeignKey(e => e.SlaCategoriaId).OnDelete(DeleteBehavior.Restrict);
    }
}
