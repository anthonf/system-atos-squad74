using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SupportAtos.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class SolicitacoesDesatribuicaoRbac : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "versao_atribuicao",
                table: "chamado",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.CreateTable(
                name: "notificacao_desatribuicao",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    UsuarioId = table.Column<int>(type: "integer", nullable: false),
                    CodigoPublico = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false),
                    Evento = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false),
                    Chave = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: false),
                    CriadoEm = table.Column<DateTime>(type: "timestamp", nullable: false),
                    LidaEm = table.Column<DateTime>(type: "timestamp", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_notificacao_desatribuicao", x => x.Id);
                    table.ForeignKey(
                        name: "FK_notificacao_desatribuicao_usuario_UsuarioId",
                        column: x => x.UsuarioId,
                        principalTable: "usuario",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "solicitacao_desatribuicao",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    ChamadoId = table.Column<int>(type: "integer", nullable: false),
                    CodigoPublico = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false),
                    SolicitanteId = table.Column<int>(type: "integer", nullable: false),
                    VersaoAtribuicao = table.Column<int>(type: "integer", nullable: false),
                    Justificativa = table.Column<string>(type: "character varying(2000)", maxLength: 2000, nullable: false),
                    Estado = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false),
                    DecisorId = table.Column<int>(type: "integer", nullable: true),
                    CriadoEm = table.Column<DateTime>(type: "timestamp", nullable: false),
                    DecididoEm = table.Column<DateTime>(type: "timestamp", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_solicitacao_desatribuicao", x => x.Id);
                    table.ForeignKey(
                        name: "FK_solicitacao_desatribuicao_chamado_ChamadoId",
                        column: x => x.ChamadoId,
                        principalTable: "chamado",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_solicitacao_desatribuicao_usuario_DecisorId",
                        column: x => x.DecisorId,
                        principalTable: "usuario",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_solicitacao_desatribuicao_usuario_SolicitanteId",
                        column: x => x.SolicitanteId,
                        principalTable: "usuario",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_notificacao_desatribuicao_UsuarioId_Chave",
                table: "notificacao_desatribuicao",
                columns: new[] { "UsuarioId", "Chave" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_solicitacao_desatribuicao_ChamadoId",
                table: "solicitacao_desatribuicao",
                column: "ChamadoId",
                unique: true,
                filter: "\"Estado\" = 'Pendente'");

            migrationBuilder.CreateIndex(
                name: "IX_solicitacao_desatribuicao_ChamadoId_Estado",
                table: "solicitacao_desatribuicao",
                columns: new[] { "ChamadoId", "Estado" });

            migrationBuilder.CreateIndex(
                name: "IX_solicitacao_desatribuicao_DecisorId",
                table: "solicitacao_desatribuicao",
                column: "DecisorId");

            migrationBuilder.CreateIndex(
                name: "IX_solicitacao_desatribuicao_SolicitanteId",
                table: "solicitacao_desatribuicao",
                column: "SolicitanteId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "notificacao_desatribuicao");

            migrationBuilder.DropTable(
                name: "solicitacao_desatribuicao");

            migrationBuilder.DropColumn(
                name: "versao_atribuicao",
                table: "chamado");
        }
    }
}
