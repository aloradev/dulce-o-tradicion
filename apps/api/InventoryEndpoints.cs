using DulceTradicion.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace DulceTradicion.Api;

internal static class InventoryEndpoints
{
    private const int PageSize = 20;

    internal static void MapInventory(this WebApplication app)
    {
        var group = app.MapGroup("/api/inventory")
            .RequireAuthorization(policy => policy.RequireRole(nameof(StaffRole.Admin), nameof(StaffRole.Purchasing)));
        group.MapGet("", ListAsync);
        group.MapGet("/{productId:guid}/entries", EntriesAsync);
    }

    private static async Task<IResult> ListAsync(int? page, string? search, OperationsDbContext db, CancellationToken ct)
    {
        var current = page ?? 1;
        if (current is < 1 or > int.MaxValue / PageSize || search?.Length > 200) return Results.BadRequest();
        var products = db.Products.AsNoTracking();
        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_");
            var pattern = "%" + term + "%";
            products = products.Where(x => EF.Functions.ILike(x.Sku, pattern, "\\") ||
                EF.Functions.ILike(x.Name, pattern, "\\"));
        }
        var rows = await products.OrderBy(x => x.Name).ThenBy(x => x.Id)
            .Skip((current - 1) * PageSize).Take(PageSize + 1)
            .Select(x => new
            {
                x.Id, x.Sku, x.Name, x.Active,
                Quantity = db.InventoryEntries.Where(entry => entry.ProductId == x.Id).Sum(entry => (long)entry.Quantity)
            }).ToListAsync(ct);
        return Results.Ok(new { items = rows.Take(PageSize), hasNext = rows.Count > PageSize });
    }

    private static async Task<IResult> EntriesAsync(Guid productId, int? page, OperationsDbContext db, CancellationToken ct)
    {
        var current = page ?? 1;
        if (current is < 1 or > int.MaxValue / PageSize) return Results.BadRequest();
        var product = await db.Products.AsNoTracking().Where(x => x.Id == productId)
            .Select(x => new { x.Id, x.Sku, x.Name }).SingleOrDefaultAsync(ct);
        if (product is null) return Results.NotFound();
        var rows = await db.InventoryEntries.AsNoTracking().Where(x => x.ProductId == productId)
            .OrderByDescending(x => x.Receipt.ReceivedAt).ThenByDescending(x => x.Receipt.Number).ThenBy(x => x.Id)
            .Skip((current - 1) * PageSize).Take(PageSize + 1)
            .Select(x => new { x.Id, x.Quantity, x.Receipt.ReceivedAt, ReceiptNumber = x.Receipt.Number,
                x.Receipt.PurchaseId, x.Receipt.Reference }).ToListAsync(ct);
        return Results.Ok(new { product, items = rows.Take(PageSize), hasNext = rows.Count > PageSize });
    }
}
