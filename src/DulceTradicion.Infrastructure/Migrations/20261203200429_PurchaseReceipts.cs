using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace DulceTradicion.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class PurchaseReceipts : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "purchase_receipts",
                schema: "dulce",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    Number = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                    PurchaseId = table.Column<Guid>(type: "uuid", nullable: false),
                    ReceivedById = table.Column<Guid>(type: "uuid", nullable: false),
                    Reference = table.Column<string>(type: "character varying(160)", maxLength: 160, nullable: true),
                    ReceivedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_purchase_receipts", x => x.Id);
                    table.ForeignKey(
                        name: "FK_purchase_receipts_staff_accounts_ReceivedById",
                        column: x => x.ReceivedById,
                        principalSchema: "dulce",
                        principalTable: "staff_accounts",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_purchase_receipts_supplier_purchases_PurchaseId",
                        column: x => x.PurchaseId,
                        principalSchema: "dulce",
                        principalTable: "supplier_purchases",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "purchase_receipt_lines",
                schema: "dulce",
                columns: table => new
                {
                    PurchaseLineId = table.Column<Guid>(type: "uuid", nullable: false),
                    ReceiptId = table.Column<Guid>(type: "uuid", nullable: false),
                    Quantity = table.Column<int>(type: "integer", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_purchase_receipt_lines", x => new { x.ReceiptId, x.PurchaseLineId });
                    table.CheckConstraint("CK_purchase_receipt_lines_quantity", "\"Quantity\" BETWEEN 1 AND 100000");
                    table.ForeignKey(
                        name: "FK_purchase_receipt_lines_purchase_receipts_ReceiptId",
                        column: x => x.ReceiptId,
                        principalSchema: "dulce",
                        principalTable: "purchase_receipts",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_purchase_receipt_lines_supplier_purchase_lines_PurchaseLine~",
                        column: x => x.PurchaseLineId,
                        principalSchema: "dulce",
                        principalTable: "supplier_purchase_lines",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_purchase_receipt_lines_PurchaseLineId",
                schema: "dulce",
                table: "purchase_receipt_lines",
                column: "PurchaseLineId");

            migrationBuilder.CreateIndex(
                name: "IX_purchase_receipts_Number",
                schema: "dulce",
                table: "purchase_receipts",
                column: "Number",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_purchase_receipts_PurchaseId_Number",
                schema: "dulce",
                table: "purchase_receipts",
                columns: new[] { "PurchaseId", "Number" });

            migrationBuilder.CreateIndex(
                name: "IX_purchase_receipts_ReceivedById",
                schema: "dulce",
                table: "purchase_receipts",
                column: "ReceivedById");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "purchase_receipt_lines",
                schema: "dulce");

            migrationBuilder.DropTable(
                name: "purchase_receipts",
                schema: "dulce");
        }
    }
}
