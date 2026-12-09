using System.Data;
using DulceTradicion.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace DulceTradicion.Api;

internal static class PurchaseEndpoints
{
    private const int PageSize = 20;

    internal static void MapPurchases(this WebApplication app)
    {
        var group = app.MapGroup("/api/purchases")
            .RequireAuthorization(policy => policy.RequireRole(nameof(StaffRole.Admin), nameof(StaffRole.Purchasing)));
        group.MapGet("", ListAsync);
        group.MapGet("/{id:guid}", DetailsAsync);
        group.MapGet("/orders", ListOrdersAsync);
        group.MapGet("/orders/{id:guid}", PendingAsync);
        group.MapPost("", CreateAsync).AddEndpointFilter(SessionAccess.CheckCsrf);
        ReceiptEndpoints.Map(group);
    }

    private static async Task<IResult> ListAsync(int? page, OperationsDbContext db, CancellationToken ct)
    {
        var current = page ?? 1;
        if (current is < 1 or > int.MaxValue / PageSize) return Results.BadRequest();
        var rows = await db.SupplierPurchases.AsNoTracking().OrderByDescending(x => x.Number)
            .Skip((current - 1) * PageSize).Take(PageSize + 1)
            .Select(x => new { x.Id, x.Number, x.SupplierName, OrderNumber = x.SalesOrder == null ? (long?)null : x.SalesOrder.Number,
                x.SupplierReference, x.CreatedAt, Subtotal = x.Lines.Sum(line => line.Quantity * line.UnitCost) })
            .ToListAsync(ct);
        return Results.Ok(new { items = rows.Take(PageSize), hasNext = rows.Count > PageSize });
    }

    private static async Task<IResult> ListOrdersAsync(int? page, string? search, OperationsDbContext db, CancellationToken ct)
    {
        var current = page ?? 1;
        if (current is < 1 or > int.MaxValue / PageSize || search?.Length > 200) return Results.BadRequest();
        var query = db.SalesOrders.AsNoTracking();
        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim();
            var pattern = "%" + term.Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_") + "%";
            var number = long.TryParse(term, out var parsed) ? parsed : 0;
            query = query.Where(order => order.Number == number || EF.Functions.ILike(order.CustomerName, pattern, "\\"));
        }
        var rows = await query.OrderByDescending(x => x.Number).Skip((current - 1) * PageSize).Take(PageSize + 1)
            .Select(x => new { x.Id, x.Number, x.CustomerName, Active = true }).ToListAsync(ct);
        return Results.Ok(new { items = rows.Take(PageSize), hasNext = rows.Count > PageSize });
    }

    private static async Task<IResult> PendingAsync(Guid id, OperationsDbContext db, CancellationToken ct)
    {
        var order = await db.SalesOrders.AsNoTracking().Include(x => x.Lines).SingleOrDefaultAsync(x => x.Id == id, ct);
        if (order is null) return Results.NotFound();
        var reserved = await AllocatedAsync(db, order.Lines.Select(x => x.Id).ToArray(), ct);
        return Results.Ok(order.Lines.OrderBy(x => x.ProductName).ThenBy(x => x.Id)
            .Select(x => new { x.Id, x.Sku, x.ProductName, Pending = x.Quantity - reserved.GetValueOrDefault(x.Id) })
            .Where(x => x.Pending > 0));
    }

    private static async Task<IResult> DetailsAsync(Guid id, OperationsDbContext db, CancellationToken ct)
    {
        var purchase = await db.SupplierPurchases.AsNoTracking()
            .Include(x => x.SalesOrder).Include(x => x.Lines).ThenInclude(line => line.SalesOrderLine)
            .Include(x => x.Lines).ThenInclude(line => line.Product)
            .SingleOrDefaultAsync(x => x.Id == id, ct);
        if (purchase is null) return Results.NotFound();
        var received = await ReceiptEndpoints.ReceivedAsync(db, purchase.Lines.Select(line => line.Id).ToArray(), ct);
        return Results.Ok(new
        {
            purchase.Id, purchase.Number, purchase.SupplierName, purchase.SupplierReference, purchase.CreatedAt,
            OrderNumber = purchase.SalesOrder?.Number,
            Lines = purchase.Lines.OrderBy(line => line.SalesOrderLine?.ProductName ?? line.Product.Name).ThenBy(line => line.Id)
                .Select(line => new { line.Id, Sku = line.SalesOrderLine?.Sku ?? line.Product.Sku,
                    ProductName = line.SalesOrderLine?.ProductName ?? line.Product.Name, line.Quantity, line.AllocatedQuantity, line.UnitCost,
                    Received = received.GetValueOrDefault(line.Id) }),
            Subtotal = purchase.Lines.Sum(line => line.Quantity * line.UnitCost)
        });
    }

    private static async Task<IResult> CreateAsync(PurchaseInput input, OperationsDbContext db, CancellationToken ct)
    {
        var reference = string.IsNullOrWhiteSpace(input.SupplierReference) ? null : input.SupplierReference.Trim();
        if (input.Id == Guid.Empty || input.SupplierId == Guid.Empty || input.SalesOrderId == Guid.Empty)
            return Invalid("Selecciona un proveedor y verifica el pedido, si aplica.");
        if (reference?.Length > 160) return Invalid("Captura una referencia de hasta 160 caracteres.");
        if (input.Lines is not { Length: >= 1 and <= 100 } || input.Lines.Any(x => x is null ||
            x.SalesOrderLineId == Guid.Empty || x.ProductId == Guid.Empty || x.Quantity is < 1 or > 100000 ||
            x.Assigned < 0 || x.Assigned > x.Quantity ||
            (x.SalesOrderLineId is null ? x.ProductId is null || x.Assigned != 0 : input.SalesOrderId is null) ||
            x.UnitCost <= 0 || x.UnitCost > 9_999_999_999.99m || decimal.Round(x.UnitCost, 2) != x.UnitCost))
            return Invalid("Captura partidas con cantidades enteras positivas y costos con hasta dos decimales.");

        var lines = input.Lines.Select(x => x!).ToArray();
        var ids = lines.Where(x => x.SalesOrderLineId.HasValue).Select(x => x.SalesOrderLineId!.Value).ToArray();
        var stockIds = lines.Where(x => x.SalesOrderLineId is null).Select(x => x.ProductId!.Value).ToArray();
        if (ids.Distinct().Count() != ids.Length || stockIds.Distinct().Count() != stockIds.Length)
            return Invalid("Incluye cada partida o producto de almacén una sola vez.");

        var existing = await FindAsync(db, input.Id, ct);
        if (existing is not null) return Match(existing, input, reference, lines);

        // PostgreSQL serializable isolation rejects concurrent allocations based on the same pending quantities.
        await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        try
        {
            var supplier = await db.Suppliers.AsNoTracking().Where(x => x.Id == input.SupplierId && x.Active)
                .Select(x => x.TradeName ?? x.LegalName).SingleOrDefaultAsync(ct);
            if (supplier is null) return Invalid("Selecciona un proveedor activo.");
            if (input.SalesOrderId.HasValue && !await db.SalesOrders.AnyAsync(x => x.Id == input.SalesOrderId, ct))
                return Invalid("Selecciona un pedido vigente.");
            var available = await db.SalesOrders.AsNoTracking().Where(x => x.Id == input.SalesOrderId)
                .SelectMany(x => x.Lines).Where(x => ids.Contains(x.Id))
                .ToDictionaryAsync(x => x.Id, x => new { x.Quantity, x.ProductId }, ct);
            if (available.Count != ids.Length || lines.Any(line => line.SalesOrderLineId is Guid lineId &&
                line.ProductId.HasValue && available[lineId].ProductId != line.ProductId))
                return Invalid("Selecciona solo partidas del pedido elegido.");
            if (await db.Products.CountAsync(x => x.Active && stockIds.Contains(x.Id), ct) != stockIds.Length)
                return Invalid("Selecciona productos activos para almacén.");
            var allocated = await AllocatedAsync(db, ids, ct);
            if (lines.Any(line => line.SalesOrderLineId is Guid lineId &&
                line.Assigned > available[lineId].Quantity - allocated.GetValueOrDefault(lineId)))
                return Conflict("Una cantidad supera lo pendiente de comprar. Actualiza las partidas y vuelve a intentarlo.");
            var purchase = new SupplierPurchase
            {
                Id = input.Id, SupplierId = input.SupplierId, SupplierName = supplier,
                SalesOrderId = input.SalesOrderId, SupplierReference = reference
            };
            purchase.Lines.AddRange(lines.Select(x => new SupplierPurchaseLine
            {
                SalesOrderLineId = x.SalesOrderLineId,
                ProductId = x.SalesOrderLineId is Guid lineId ? available[lineId].ProductId : x.ProductId!.Value,
                Quantity = x.Quantity, AllocatedQuantity = x.Assigned, UnitCost = x.UnitCost
            }));
            db.Add(purchase);
            await db.SaveChangesAsync(ct);
            await transaction.CommitAsync(ct);
            return Results.Created($"/api/purchases/{purchase.Id}", new PurchaseLink(purchase.Id));
        }
        catch (Exception ex) when (ex is PostgresException { SqlState: PostgresErrorCodes.SerializationFailure } ||
            ex is DbUpdateException { InnerException: PostgresException { SqlState: PostgresErrorCodes.SerializationFailure } })
        {
            return Conflict("Hubo una compra simultánea. Actualiza las partidas antes de volver a registrar.");
        }
        catch (DbUpdateException ex) when (ex.InnerException is PostgresException
            { SqlState: PostgresErrorCodes.UniqueViolation, ConstraintName: "PK_supplier_purchases" })
        {
            await transaction.RollbackAsync(ct);
        }
        var concurrent = await FindAsync(db, input.Id, ct);
        return concurrent is null ? Conflict("No se pudo registrar la compra. Vuelve a intentarlo.") : Match(concurrent, input, reference, lines);
    }

    private static Task<Dictionary<Guid, int>> AllocatedAsync(OperationsDbContext db, Guid[] ids, CancellationToken ct) =>
        db.Set<SupplierPurchaseLine>().AsNoTracking().Where(x => x.SalesOrderLineId.HasValue && ids.Contains(x.SalesOrderLineId.Value))
            .GroupBy(x => x.SalesOrderLineId!.Value).Select(x => new { Id = x.Key, Quantity = x.Sum(line => line.AllocatedQuantity) })
            .ToDictionaryAsync(x => x.Id, x => x.Quantity, ct);

    private static Task<SupplierPurchase?> FindAsync(OperationsDbContext db, Guid id, CancellationToken ct) =>
        db.SupplierPurchases.AsNoTracking().Include(x => x.Lines).SingleOrDefaultAsync(x => x.Id == id, ct);

    private static IResult Match(SupplierPurchase existing, PurchaseInput input, string? reference, LineInput[] lines)
    {
        if (existing.SupplierId == input.SupplierId && existing.SalesOrderId == input.SalesOrderId &&
            existing.SupplierReference == reference && existing.Lines.Count == lines.Length && existing.Lines.All(line =>
                lines.Any(value => value.SalesOrderLineId == line.SalesOrderLineId &&
                    (value.ProductId is null || value.ProductId == line.ProductId) &&
                    value.Assigned == line.AllocatedQuantity && value.Quantity == line.Quantity && value.UnitCost == line.UnitCost)))
            return Results.Ok(new PurchaseLink(existing.Id));
        return Conflict("Este intento ya corresponde a otra compra. Consulta la lista antes de continuar.");
    }

    private static IResult Conflict(string message) => Results.Conflict(new { message });
    private static IResult Invalid(string message) => Results.ValidationProblem(new Dictionary<string, string[]> { ["purchase"] = [message] });
    internal sealed record PurchaseInput(Guid Id, Guid SupplierId, Guid? SalesOrderId, string? SupplierReference, LineInput?[]? Lines);
    internal sealed record LineInput(Guid? SalesOrderLineId, int Quantity, decimal UnitCost, Guid? ProductId, int? AllocatedQuantity)
    {
        public int Assigned => AllocatedQuantity ?? (SalesOrderLineId.HasValue ? Quantity : 0);
    }
    private sealed record PurchaseLink(Guid Id);
}
