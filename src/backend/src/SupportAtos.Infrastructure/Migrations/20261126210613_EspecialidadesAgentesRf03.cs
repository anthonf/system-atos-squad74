using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SupportAtos.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class EspecialidadesAgentesRf03 : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "usuario_especialidade",
                columns: table => new
                {
                    usuario_id = table.Column<int>(type: "integer", nullable: false),
                    sla_config_id = table.Column<int>(type: "integer", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_usuario_especialidade", x => new { x.usuario_id, x.sla_config_id });
                    table.ForeignKey(
                        name: "FK_usuario_especialidade_sla_config_sla_config_id",
                        column: x => x.sla_config_id,
                        principalTable: "sla_config",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_usuario_especialidade_usuario_usuario_id",
                        column: x => x.usuario_id,
                        principalTable: "usuario",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_usuario_especialidade_sla_config_id",
                table: "usuario_especialidade",
                column: "sla_config_id");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "usuario_especialidade");
        }
    }
}
