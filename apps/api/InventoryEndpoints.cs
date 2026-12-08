using System.Data;
using System.Security.Claims;
using DulceTradicion.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Npgsql;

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
        group.MapGet("/{productId:guid}/exits", ExitsAsync);
        group.MapGet("/{productId:guid}/counts", CountHistoryAsync);
        group.MapPost("/{productId:guid}/counts", CountAsync)
            .RequireAuthorization(nameof(StaffRole.Admin)).AddEndpointFilter(SessionAccess.CheckCsrf);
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
        var pageProducts = products.OrderBy(x => x.Name).ThenBy(x => x.Id)
            .Skip((current - 1) * PageSize).Take(PageSize + 1);
        var rows = await WithBalances(pageProducts, db).ToListAsync(ct);
        return Results.Ok(new { items = rows.Take(PageSize), hasNext = rows.Count > PageSize });
    }

    private static async Task<IResult> EntriesAsync(Guid productId, int? page, OperationsDbContext db, CancellationToken ct)
    {
        var current = page ?? 1;
        if (current is < 1 or > int.MaxValue / PageSize) return Results.BadRequest();
        var product = await WithBalances(db.Products.AsNoTracking().Where(x => x.Id == productId), db).SingleOrDefaultAsync(ct);
        if (product is null) return Results.NotFound();
        var rows = await db.InventoryEntries.AsNoTracking().Where(x => x.ProductId == productId)
            .OrderByDescending(x => x.Receipt.ReceivedAt).ThenByDescending(x => x.Receipt.Number).ThenBy(x => x.Id)
            .Skip((current - 1) * PageSize).Take(PageSize + 1)
            .Select(x => new { x.Id, x.Quantity, x.Receipt.ReceivedAt, ReceiptNumber = x.Receipt.Number,
                x.Receipt.PurchaseId, x.Receipt.Reference }).ToListAsync(ct);
        return Results.Ok(new { product, items = rows.Take(PageSize), hasNext = rows.Count > PageSize });
    }

    private static async Task<IResult> ExitsAsync(Guid productId, int? page, OperationsDbContext db, CancellationToken ct)
    {
        var current = page ?? 1;
        if (current is < 1 or > int.MaxValue / PageSize) return Results.BadRequest();
        var product = await WithBalances(db.Products.AsNoTracking().Where(x => x.Id == productId), db).SingleOrDefaultAsync(ct);
        if (product is null) return Results.NotFound();
        var rows = await db.OrderDeliveryLines.AsNoTracking().Where(x => x.SalesOrderLine.ProductId == productId)
            .OrderByDescending(x => x.Delivery.Number).ThenBy(x => x.SalesOrderLineId)
            .Skip((current - 1) * PageSize).Take(PageSize + 1)
            .Select(x => new { x.DeliveryId, x.SalesOrderLineId, x.Quantity, x.Delivery.DeliveredAt,
                DeliveryNumber = x.Delivery.Number, OrderNumber = x.Delivery.SalesOrder.Number }).ToListAsync(ct);
        return Results.Ok(new { product, items = rows.Take(PageSize), hasNext = rows.Count > PageSize });
    }

    internal static IQueryable<StockRow> WithBalances(IQueryable<CatalogProduct> products, OperationsDbContext db) =>
        from product in products
        let shipped = db.OrderDeliveryLines.Where(x => x.SalesOrderLine.ProductId == product.Id).Sum(x => (long)x.Quantity)
        select new StockRow(product.Id, product.Sku, product.Name, product.Active,
            db.InventoryEntries.Where(x => x.ProductId == product.Id).Sum(x => (long)x.Quantity) +
            db.InventoryCounts.Where(x => x.ProductId == product.Id).Sum(x => x.CountedQuantity - x.PreviousQuantity) -
            shipped,
            db.StockReservations.Where(x => x.SalesOrderLine.ProductId == product.Id)
                .Sum(x => (long)x.Quantity - x.PreviousQuantity) - shipped);

    private static async Task<IResult> CountAsync(Guid productId, CountInput input, ClaimsPrincipal user,
        OperationsDbContext db, CancellationToken ct)
    {
        if (!Guid.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier), out var actor)) return Results.Unauthorized();
        var reason = input.Reason?.Trim();
        const long maxSafeQuantity = 9_007_199_254_740_991;
        if (input.Id == Guid.Empty || input.ExpectedQuantity is null or < 0 or > maxSafeQuantity ||
            input.CountedQuantity is null or < 0 or > maxSafeQuantity || string.IsNullOrEmpty(reason) || reason.Length > 300)
            return Results.ValidationProblem(new Dictionary<string, string[]>
            {
                ["count"] = ["Captura una cantidad entera no negativa y un motivo de hasta 300 caracteres."]
            });
        var existing = await FindCountAsync(input.Id, db, ct);
        if (existing is not null) return Match(existing, productId, input, reason);

        // A concurrent stock change must not silently overwrite the balance the user reviewed.
        await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        try
        {
            var product = await WithBalances(db.Products.Where(x => x.Id == productId), db).SingleOrDefaultAsync(ct);
            if (product is null) return Results.NotFound();
            if (product.Quantity != input.ExpectedQuantity) return Changed();
            db.InventoryCounts.Add(new InventoryCount
            {
                Id = input.Id, ProductId = productId, CountedById = actor, Reason = reason,
                PreviousQuantity = product.Quantity, CountedQuantity = input.CountedQuantity.Value
            });
            await db.SaveChangesAsync(ct);
            await transaction.CommitAsync(ct);
            return Results.NoContent();
        }
        catch (Exception ex) when (ex is PostgresException { SqlState: PostgresErrorCodes.SerializationFailure } ||
            ex is DbUpdateException { InnerException: PostgresException { SqlState: PostgresErrorCodes.SerializationFailure } })
        {
            return Changed();
        }
        catch (DbUpdateException ex) when (ex.InnerException is PostgresException
            { SqlState: PostgresErrorCodes.UniqueViolation, ConstraintName: "PK_inventory_counts" })
        {
            await transaction.RollbackAsync(ct);
        }
        var concurrent = await FindCountAsync(input.Id, db, ct);
        return concurrent is null ? Changed() : Match(concurrent, productId, input, reason);
    }

    private static async Task<IResult> CountHistoryAsync(Guid productId, int? page, OperationsDbContext db, CancellationToken ct)
    {
        var current = page ?? 1;
        if (current is < 1 or > int.MaxValue / PageSize) return Results.BadRequest();
        var product = await WithBalances(db.Products.AsNoTracking().Where(x => x.Id == productId), db).SingleOrDefaultAsync(ct);
        if (product is null) return Results.NotFound();
        var rows = await db.InventoryCounts.AsNoTracking().Where(x => x.ProductId == productId)
            .OrderByDescending(x => x.CountedAt).ThenBy(x => x.Id).Skip((current - 1) * PageSize).Take(PageSize + 1)
            .Select(x => new { x.Id, x.CountedAt, x.PreviousQuantity, x.CountedQuantity, x.Reason }).ToListAsync(ct);
        return Results.Ok(new { product, items = rows.Take(PageSize), hasNext = rows.Count > PageSize });
    }

    private static Task<InventoryCount?> FindCountAsync(Guid id, OperationsDbContext db, CancellationToken ct) =>
        db.InventoryCounts.AsNoTracking().SingleOrDefaultAsync(x => x.Id == id, ct);

    private static IResult Match(InventoryCount count, Guid productId, CountInput input, string reason) =>
        count.ProductId == productId && count.PreviousQuantity == input.ExpectedQuantity &&
        count.CountedQuantity == input.CountedQuantity && count.Reason == reason
            ? Results.NoContent()
            : Results.Conflict(new { message = "Este intento ya corresponde a otro conteo. Revisa el historial." });

    private static IResult Changed() =>
        Results.Conflict(new { message = "Las existencias cambiaron. Consulta el saldo vigente antes de registrar el conteo." });

    internal sealed record StockRow(Guid Id, string Sku, string Name, bool Active, long Quantity, long Reserved)
    {
        public long Available => Math.Max(0, Quantity - Reserved);
        public long Shortfall => Math.Max(0, Reserved - Quantity);
    }
    internal sealed record CountInput(Guid Id, long? ExpectedQuantity, long? CountedQuantity, string? Reason);
}
