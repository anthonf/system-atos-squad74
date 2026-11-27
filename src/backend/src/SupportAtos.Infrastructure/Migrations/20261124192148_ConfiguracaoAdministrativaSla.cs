using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SupportAtos.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class ConfiguracaoAdministrativaSla : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "versao",
                table: "sla_config",
                type: "integer",
                nullable: false,
                defaultValue: 1);

            migrationBuilder.AlterColumn<int>(
                name: "chamado_id",
                table: "log_auditoria",
                type: "integer",
                nullable: true,
                oldClrType: typeof(int),
                oldType: "integer");

            migrationBuilder.AddColumn<int>(
                name: "sla_config_id",
                table: "log_auditoria",
                type: "integer",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_log_auditoria_sla_config_id",
                table: "log_auditoria",
                column: "sla_config_id");

            migrationBuilder.AddForeignKey(
                name: "FK_log_auditoria_sla_config_sla_config_id",
                table: "log_auditoria",
                column: "sla_config_id",
                principalTable: "sla_config",
                principalColumn: "id");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // Recusa rollback que apagaria o vínculo dos registros administrativos já auditados.
            migrationBuilder.Sql("""
                DO $$ BEGIN
                    IF EXISTS (SELECT 1 FROM log_auditoria WHERE chamado_id IS NULL) THEN
                        RAISE EXCEPTION 'Rollback bloqueado: existem auditorias administrativas de SLA.';
                    END IF;
                END $$;
                """);
            migrationBuilder.DropForeignKey(
                name: "FK_log_auditoria_sla_config_sla_config_id",
                table: "log_auditoria");

            migrationBuilder.DropIndex(
                name: "IX_log_auditoria_sla_config_id",
                table: "log_auditoria");

            migrationBuilder.DropColumn(
                name: "versao",
                table: "sla_config");

            migrationBuilder.DropColumn(
                name: "sla_config_id",
                table: "log_auditoria");

            migrationBuilder.AlterColumn<int>(
                name: "chamado_id",
                table: "log_auditoria",
                type: "integer",
                nullable: false,
                defaultValue: 0,
                oldClrType: typeof(int),
                oldType: "integer",
                oldNullable: true);
        }
    }
}
