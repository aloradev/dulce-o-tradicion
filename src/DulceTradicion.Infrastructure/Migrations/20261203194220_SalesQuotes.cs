using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace DulceTradicion.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class SalesQuotes : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "sales_quotes",
                schema: "dulce",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    Number = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                    CustomerId = table.Column<Guid>(type: "uuid", nullable: false),
                    CustomerName = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    ConfirmedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    Notes = table.Column<string>(type: "character varying(1000)", maxLength: 1000, nullable: true),
                    Version = table.Column<Guid>(type: "uuid", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_sales_quotes", x => x.Id);
                    table.ForeignKey(
                        name: "FK_sales_quotes_customers_CustomerId",
                        column: x => x.CustomerId,
                        principalSchema: "dulce",
                        principalTable: "customers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "sales_quote_lines",
                schema: "dulce",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    ProductId = table.Column<Guid>(type: "uuid", nullable: false),
                    Sku = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    ProductName = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    Quantity = table.Column<int>(type: "integer", nullable: false),
                    UnitPrice = table.Column<decimal>(type: "numeric(12,2)", precision: 12, scale: 2, nullable: false),
                    QuoteId = table.Column<Guid>(type: "uuid", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_sales_quote_lines", x => x.Id);
                    table.CheckConstraint("CK_sales_quote_lines_amount", "\"Quantity\" BETWEEN 1 AND 100000 AND \"UnitPrice\" > 0");
                    table.ForeignKey(
                        name: "FK_sales_quote_lines_products_ProductId",
                        column: x => x.ProductId,
                        principalSchema: "dulce",
                        principalTable: "products",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_sales_quote_lines_sales_quotes_QuoteId",
                        column: x => x.QuoteId,
                        principalSchema: "dulce",
                        principalTable: "sales_quotes",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_sales_quote_lines_ProductId",
                schema: "dulce",
                table: "sales_quote_lines",
                column: "ProductId");

            migrationBuilder.CreateIndex(
                name: "IX_sales_quote_lines_QuoteId",
                schema: "dulce",
                table: "sales_quote_lines",
                column: "QuoteId");

            migrationBuilder.CreateIndex(
                name: "IX_sales_quotes_CustomerId",
                schema: "dulce",
                table: "sales_quotes",
                column: "CustomerId");

            migrationBuilder.CreateIndex(
                name: "IX_sales_quotes_Number",
                schema: "dulce",
                table: "sales_quotes",
                column: "Number",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "sales_quote_lines",
                schema: "dulce");

            migrationBuilder.DropTable(
                name: "sales_quotes",
                schema: "dulce");
        }
    }
}
