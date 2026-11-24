using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SupportAtos.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class AdicionarAlertasSla : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "alerta_sla",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    chamado_id = table.Column<int>(type: "integer", nullable: false),
                    dimensao = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false),
                    nivel = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false),
                    prazo = table.Column<DateTime>(type: "timestamp", nullable: false),
                    avaliado_em = table.Column<DateTime>(type: "timestamp", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_alerta_sla", x => x.id);
                    table.CheckConstraint("ck_alerta_sla_dimensao", "dimensao IN ('Resposta', 'Resolucao')");
                    table.CheckConstraint("ck_alerta_sla_nivel", "nivel IN ('Preventivo', 'Estouro')");
                    table.ForeignKey(
                        name: "FK_alerta_sla_chamado_chamado_id",
                        column: x => x.chamado_id,
                        principalTable: "chamado",
                        principalColumn: "id");
                });

            migrationBuilder.CreateTable(
                name: "alerta_sla_entrega",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    alerta_sla_id = table.Column<Guid>(type: "uuid", nullable: false),
                    destinatario_id = table.Column<int>(type: "integer", nullable: false),
                    canal = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false),
                    status = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false),
                    tentativas = table.Column<int>(type: "integer", nullable: false),
                    criado_em = table.Column<DateTime>(type: "timestamp", nullable: false),
                    proxima_tentativa_em = table.Column<DateTime>(type: "timestamp", nullable: true),
                    token_reserva = table.Column<Guid>(type: "uuid", nullable: true),
                    reservada_ate = table.Column<DateTime>(type: "timestamp", nullable: true),
                    enviada_em = table.Column<DateTime>(type: "timestamp", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_alerta_sla_entrega", x => x.id);
                    table.CheckConstraint("ck_entrega_sla_canal", "canal IN ('Painel', 'Email')");
                    table.CheckConstraint("ck_entrega_sla_reserva", "status <> 'Reservada' OR (token_reserva IS NOT NULL AND reservada_ate IS NOT NULL)");
                    table.CheckConstraint("ck_entrega_sla_status", "status IN ('Pendente', 'Reservada', 'Enviada', 'Falha')");
                    table.CheckConstraint("ck_entrega_sla_tentativas", "tentativas >= 0");
                    table.ForeignKey(
                        name: "FK_alerta_sla_entrega_alerta_sla_alerta_sla_id",
                        column: x => x.alerta_sla_id,
                        principalTable: "alerta_sla",
                        principalColumn: "id");
                    table.ForeignKey(
                        name: "FK_alerta_sla_entrega_usuario_destinatario_id",
                        column: x => x.destinatario_id,
                        principalTable: "usuario",
                        principalColumn: "id");
                });

            migrationBuilder.CreateIndex(
                name: "IX_alerta_sla_chamado_id_dimensao_nivel",
                table: "alerta_sla",
                columns: new[] { "chamado_id", "dimensao", "nivel" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_alerta_sla_entrega_alerta_sla_id_destinatario_id_canal",
                table: "alerta_sla_entrega",
                columns: new[] { "alerta_sla_id", "destinatario_id", "canal" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_alerta_sla_entrega_canal_status_proxima_tentativa_em_reserv~",
                table: "alerta_sla_entrega",
                columns: new[] { "canal", "status", "proxima_tentativa_em", "reservada_ate" });

            migrationBuilder.CreateIndex(
                name: "IX_alerta_sla_entrega_destinatario_id",
                table: "alerta_sla_entrega",
                column: "destinatario_id");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "alerta_sla_entrega");

            migrationBuilder.DropTable(
                name: "alerta_sla");
        }
    }
}
