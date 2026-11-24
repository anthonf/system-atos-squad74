using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SupportAtos.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class PermitirCancelamentoEntregaSla : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_entrega_sla_status",
                table: "alerta_sla_entrega");

            migrationBuilder.AddCheckConstraint(
                name: "ck_entrega_sla_status",
                table: "alerta_sla_entrega",
                sql: "status IN ('Pendente', 'Reservada', 'Enviada', 'Falha', 'Cancelada')");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_entrega_sla_status",
                table: "alerta_sla_entrega");

            migrationBuilder.AddCheckConstraint(
                name: "ck_entrega_sla_status",
                table: "alerta_sla_entrega",
                sql: "status IN ('Pendente', 'Reservada', 'Enviada', 'Falha')");
        }
    }
}
