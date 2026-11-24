using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using SupportAtos.Domain.Entities;

namespace SupportAtos.Infrastructure.Persistence.Configurations;

public sealed class EntregaAlertaSlaConfiguration : IEntityTypeConfiguration<EntregaAlertaSla>
{
    public void Configure(EntityTypeBuilder<EntregaAlertaSla> builder)
    {
        builder.ToTable("alerta_sla_entrega", t =>
        {
            t.HasCheckConstraint("ck_entrega_sla_canal", "canal IN ('Painel', 'Email')");
            t.HasCheckConstraint("ck_entrega_sla_status", "status IN ('Pendente', 'Reservada', 'Enviada', 'Falha', 'Cancelada')");
            t.HasCheckConstraint("ck_entrega_sla_tentativas", "tentativas >= 0");
            t.HasCheckConstraint("ck_entrega_sla_reserva", "status <> 'Reservada' OR (token_reserva IS NOT NULL AND reservada_ate IS NOT NULL)");
        });
        builder.HasKey(e => e.Id);
        builder.Property(e => e.Id).HasColumnName("id").ValueGeneratedNever();
        builder.Property(e => e.AlertaSlaId).HasColumnName("alerta_sla_id");
        builder.Property(e => e.DestinatarioId).HasColumnName("destinatario_id");
        builder.Property(e => e.Canal).HasColumnName("canal").HasConversion<string>().HasMaxLength(20);
        builder.Property(e => e.Status).HasColumnName("status").HasConversion<string>().HasMaxLength(20);
        builder.Property(e => e.Tentativas).HasColumnName("tentativas");
        builder.Property(e => e.CriadoEm).HasColumnName("criado_em").HasColumnType("timestamp");
        builder.Property(e => e.ProximaTentativaEm).HasColumnName("proxima_tentativa_em").HasColumnType("timestamp");
        builder.Property(e => e.TokenReserva).HasColumnName("token_reserva");
        builder.Property(e => e.ReservadaAte).HasColumnName("reservada_ate").HasColumnType("timestamp");
        builder.Property(e => e.EnviadaEm).HasColumnName("enviada_em").HasColumnType("timestamp");
        builder.Property(e => e.LidaEm).HasColumnName("lida_em").HasColumnType("timestamp");
        builder.HasIndex(e => new { e.DestinatarioId, e.Canal, e.CriadoEm, e.Id }).IsDescending(false, false, true, true);
        builder.HasIndex(e => e.DestinatarioId, "IX_entrega_sla_painel_nao_lida")
            .HasFilter("canal = 'Painel' AND lida_em IS NULL");
        builder.HasIndex(e => new { e.AlertaSlaId, e.DestinatarioId, e.Canal }).IsUnique();
        builder.HasIndex(e => e.DestinatarioId);
        builder.HasIndex(e => new { e.Canal, e.Status, e.ProximaTentativaEm, e.ReservadaAte });
        builder.HasOne<Usuario>().WithMany().HasForeignKey(e => e.DestinatarioId).OnDelete(DeleteBehavior.NoAction);
    }
}
