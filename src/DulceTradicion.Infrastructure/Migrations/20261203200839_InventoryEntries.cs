using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace DulceTradicion.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class InventoryEntries : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "inventory_entries",
                schema: "dulce",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    ProductId = table.Column<Guid>(type: "uuid", nullable: false),
                    ReceiptId = table.Column<Guid>(type: "uuid", nullable: false),
                    PurchaseLineId = table.Column<Guid>(type: "uuid", nullable: false),
                    Quantity = table.Column<int>(type: "integer", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_inventory_entries", x => x.Id);
                    table.CheckConstraint("CK_inventory_entries_quantity", "\"Quantity\" BETWEEN 1 AND 100000");
                    table.ForeignKey(
                        name: "FK_inventory_entries_products_ProductId",
                        column: x => x.ProductId,
                        principalSchema: "dulce",
                        principalTable: "products",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_inventory_entries_purchase_receipt_lines_ReceiptId_Purchase~",
                        columns: x => new { x.ReceiptId, x.PurchaseLineId },
                        principalSchema: "dulce",
                        principalTable: "purchase_receipt_lines",
                        principalColumns: new[] { "ReceiptId", "PurchaseLineId" },
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_inventory_entries_purchase_receipts_ReceiptId",
                        column: x => x.ReceiptId,
                        principalSchema: "dulce",
                        principalTable: "purchase_receipts",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_inventory_entries_ProductId",
                schema: "dulce",
                table: "inventory_entries",
                column: "ProductId");

            migrationBuilder.CreateIndex(
                name: "IX_inventory_entries_ReceiptId_PurchaseLineId",
                schema: "dulce",
                table: "inventory_entries",
                columns: new[] { "ReceiptId", "PurchaseLineId" },
                unique: true);

            migrationBuilder.Sql("""
                INSERT INTO dulce.inventory_entries ("Id", "ProductId", "ReceiptId", "PurchaseLineId", "Quantity")
                SELECT gen_random_uuid(), order_line."ProductId", receipt_line."ReceiptId",
                    receipt_line."PurchaseLineId", receipt_line."Quantity"
                FROM dulce.purchase_receipt_lines AS receipt_line
                JOIN dulce.supplier_purchase_lines AS purchase_line ON purchase_line."Id" = receipt_line."PurchaseLineId"
                JOIN dulce.sales_order_lines AS order_line ON order_line."Id" = purchase_line."SalesOrderLineId"
                ON CONFLICT ("ReceiptId", "PurchaseLineId") DO NOTHING;
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "inventory_entries",
                schema: "dulce");
        }
    }
}
