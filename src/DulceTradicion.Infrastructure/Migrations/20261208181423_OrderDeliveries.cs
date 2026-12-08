using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace DulceTradicion.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class OrderDeliveries : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "order_deliveries",
                schema: "dulce",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    Number = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                    SalesOrderId = table.Column<Guid>(type: "uuid", nullable: false),
                    RecordedById = table.Column<Guid>(type: "uuid", nullable: false),
                    DeliveredAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    Recipient = table.Column<string>(type: "character varying(160)", maxLength: 160, nullable: false),
                    Notes = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_order_deliveries", x => x.Id);
                    table.ForeignKey(
                        name: "FK_order_deliveries_sales_orders_SalesOrderId",
                        column: x => x.SalesOrderId,
                        principalSchema: "dulce",
                        principalTable: "sales_orders",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_order_deliveries_staff_accounts_RecordedById",
                        column: x => x.RecordedById,
                        principalSchema: "dulce",
                        principalTable: "staff_accounts",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "order_delivery_lines",
                schema: "dulce",
                columns: table => new
                {
                    DeliveryId = table.Column<Guid>(type: "uuid", nullable: false),
                    SalesOrderLineId = table.Column<Guid>(type: "uuid", nullable: false),
                    Quantity = table.Column<int>(type: "integer", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_order_delivery_lines", x => new { x.DeliveryId, x.SalesOrderLineId });
                    table.CheckConstraint("CK_order_delivery_lines_quantity", "\"Quantity\" BETWEEN 1 AND 100000");
                    table.ForeignKey(
                        name: "FK_order_delivery_lines_order_deliveries_DeliveryId",
                        column: x => x.DeliveryId,
                        principalSchema: "dulce",
                        principalTable: "order_deliveries",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_order_delivery_lines_sales_order_lines_SalesOrderLineId",
                        column: x => x.SalesOrderLineId,
                        principalSchema: "dulce",
                        principalTable: "sales_order_lines",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_order_deliveries_Number",
                schema: "dulce",
                table: "order_deliveries",
                column: "Number",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_order_deliveries_RecordedById",
                schema: "dulce",
                table: "order_deliveries",
                column: "RecordedById");

            migrationBuilder.CreateIndex(
                name: "IX_order_deliveries_SalesOrderId_Number",
                schema: "dulce",
                table: "order_deliveries",
                columns: new[] { "SalesOrderId", "Number" });

            migrationBuilder.CreateIndex(
                name: "IX_order_delivery_lines_SalesOrderLineId",
                schema: "dulce",
                table: "order_delivery_lines",
                column: "SalesOrderLineId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "order_delivery_lines",
                schema: "dulce");

            migrationBuilder.DropTable(
                name: "order_deliveries",
                schema: "dulce");
        }
    }
}
