using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace DulceTradicion.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class InvoicePayments : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "invoice_payments",
                schema: "dulce",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    FiscalId = table.Column<Guid>(type: "uuid", nullable: false),
                    Amount = table.Column<decimal>(type: "numeric(24,6)", precision: 24, scale: 6, nullable: false),
                    ReceivedOn = table.Column<DateOnly>(type: "date", nullable: false),
                    Reference = table.Column<string>(type: "character varying(160)", maxLength: 160, nullable: true),
                    RecordedById = table.Column<Guid>(type: "uuid", nullable: false),
                    RecordedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_invoice_payments", x => x.Id);
                    table.CheckConstraint("CK_invoice_payments_positive", "\"Amount\" > 0");
                    table.ForeignKey(
                        name: "FK_invoice_payments_order_invoices_FiscalId",
                        column: x => x.FiscalId,
                        principalSchema: "dulce",
                        principalTable: "order_invoices",
                        principalColumn: "FiscalId",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_invoice_payments_staff_accounts_RecordedById",
                        column: x => x.RecordedById,
                        principalSchema: "dulce",
                        principalTable: "staff_accounts",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_invoice_payments_FiscalId_ReceivedOn_Id",
                schema: "dulce",
                table: "invoice_payments",
                columns: new[] { "FiscalId", "ReceivedOn", "Id" });

            migrationBuilder.CreateIndex(
                name: "IX_invoice_payments_RecordedById",
                schema: "dulce",
                table: "invoice_payments",
                column: "RecordedById");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "invoice_payments",
                schema: "dulce");
        }
    }
}
