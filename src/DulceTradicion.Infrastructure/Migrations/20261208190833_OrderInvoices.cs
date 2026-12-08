using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace DulceTradicion.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class OrderInvoices : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "order_invoices",
                schema: "dulce",
                columns: table => new
                {
                    FiscalId = table.Column<Guid>(type: "uuid", nullable: false),
                    SalesOrderId = table.Column<Guid>(type: "uuid", nullable: false),
                    ImportedById = table.Column<Guid>(type: "uuid", nullable: false),
                    ImportedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    IssuedAt = table.Column<DateTime>(type: "timestamp without time zone", nullable: false),
                    IssuerTaxId = table.Column<string>(type: "character varying(13)", maxLength: 13, nullable: false),
                    ReceiverTaxId = table.Column<string>(type: "character varying(13)", maxLength: 13, nullable: false),
                    Series = table.Column<string>(type: "character varying(25)", maxLength: 25, nullable: true),
                    Folio = table.Column<string>(type: "character varying(40)", maxLength: 40, nullable: true),
                    Subtotal = table.Column<decimal>(type: "numeric(24,6)", precision: 24, scale: 6, nullable: false),
                    Total = table.Column<decimal>(type: "numeric(24,6)", precision: 24, scale: 6, nullable: false),
                    ContentHash = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    Xml = table.Column<byte[]>(type: "bytea", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_order_invoices", x => x.FiscalId);
                    table.ForeignKey(
                        name: "FK_order_invoices_sales_orders_SalesOrderId",
                        column: x => x.SalesOrderId,
                        principalSchema: "dulce",
                        principalTable: "sales_orders",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_order_invoices_staff_accounts_ImportedById",
                        column: x => x.ImportedById,
                        principalSchema: "dulce",
                        principalTable: "staff_accounts",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_order_invoices_ImportedById",
                schema: "dulce",
                table: "order_invoices",
                column: "ImportedById");

            migrationBuilder.CreateIndex(
                name: "IX_order_invoices_SalesOrderId_IssuedAt_FiscalId",
                schema: "dulce",
                table: "order_invoices",
                columns: new[] { "SalesOrderId", "IssuedAt", "FiscalId" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "order_invoices",
                schema: "dulce");
        }
    }
}
