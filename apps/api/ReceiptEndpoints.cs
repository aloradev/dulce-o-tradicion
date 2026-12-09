using System.Data;
using System.Security.Claims;
using DulceTradicion.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace DulceTradicion.Api;

internal static class ReceiptEndpoints
{
    internal static void Map(RouteGroupBuilder purchases)
    {
        purchases.MapGet("/{purchaseId:guid}/receipts", ListAsync);
        purchases.MapPost("/{purchaseId:guid}/receipts", RegisterAsync).AddEndpointFilter(SessionAccess.CheckCsrf);
    }

    private static async Task<IResult> ListAsync(Guid purchaseId, int? page, OperationsDbContext db, CancellationToken ct)
    {
        const int size = 20;
        var current = page ?? 1;
        if (current is < 1 or > int.MaxValue / size) return Results.BadRequest();
        if (!await db.SupplierPurchases.AnyAsync(x => x.Id == purchaseId, ct)) return Results.NotFound();
        var rows = await db.PurchaseReceipts.AsNoTracking().Where(x => x.PurchaseId == purchaseId)
            .OrderByDescending(x => x.Number).Skip((current - 1) * size).Take(size + 1)
            .Select(x => new
            {
                x.Id, x.Number, x.ReceivedAt, x.Reference,
                Lines = x.Lines.OrderBy(line => line.PurchaseLine.SalesOrderLine != null ?
                    line.PurchaseLine.SalesOrderLine.ProductName : line.PurchaseLine.Product.Name).ThenBy(line => line.PurchaseLineId)
                    .Select(line => new { line.PurchaseLineId, line.Quantity,
                        Sku = line.PurchaseLine.SalesOrderLine != null ? line.PurchaseLine.SalesOrderLine.Sku : line.PurchaseLine.Product.Sku,
                        ProductName = line.PurchaseLine.SalesOrderLine != null ?
                            line.PurchaseLine.SalesOrderLine.ProductName : line.PurchaseLine.Product.Name }).ToList()
            }).ToListAsync(ct);
        return Results.Ok(new { items = rows.Take(size), hasNext = rows.Count > size });
    }

    private static async Task<IResult> RegisterAsync(Guid purchaseId, ReceiptInput input, ClaimsPrincipal user,
        OperationsDbContext db, CancellationToken ct)
    {
        if (!Guid.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier), out var actor)) return Results.Unauthorized();
        var reference = string.IsNullOrWhiteSpace(input.Reference) ? null : input.Reference.Trim();
        if (reference?.Length > 160) return Invalid("Captura una referencia de hasta 160 caracteres.");
        if (input.Id == Guid.Empty || input.Lines is not { Length: >= 1 and <= 100 } ||
            input.Lines.Any(x => x is null || x.PurchaseLineId == Guid.Empty || x.Quantity is < 1 or > 100000))
            return Invalid("Agrega partidas con cantidades enteras de 1 a 100,000.");
        var lines = input.Lines.Select(x => x!).ToArray();
        if (lines.Select(x => x.PurchaseLineId).Distinct().Count() != lines.Length)
            return Invalid("Registra cada partida una sola vez.");
        var quantities = lines.ToDictionary(line => line.PurchaseLineId, line => line.Quantity);
        var existing = await FindAsync(db, input.Id, ct);
        if (existing is not null) return Match(existing, purchaseId, reference, quantities);

        // Serialize the check and write so simultaneous receipts cannot exceed the ordered quantity.
        await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        try
        {
            var ids = quantities.Keys.ToArray();
            var ordered = await db.SupplierPurchases.Where(x => x.Id == purchaseId).SelectMany(x => x.Lines)
                .Where(x => ids.Contains(x.Id))
                .Select(x => new { x.Id, x.Quantity, x.ProductId, x.SalesOrderLineId, x.AllocatedQuantity }).ToDictionaryAsync(x => x.Id, ct);
            if (ordered.Count != ids.Length) return Invalid("Selecciona partidas de esta compra.");
            var received = await ReceivedAsync(db, ids, ct);
            if (lines.Any(x => x.Quantity > ordered[x.PurchaseLineId].Quantity - received.GetValueOrDefault(x.PurchaseLineId)))
                return Conflict("Una cantidad supera lo pendiente. Actualiza la compra y revisa las partidas.");

            var receipt = new PurchaseReceipt { Id = input.Id, PurchaseId = purchaseId, Reference = reference, ReceivedById = actor };
            receipt.Lines.AddRange(lines.Select(x => new PurchaseReceiptLine { PurchaseLineId = x.PurchaseLineId, Quantity = x.Quantity }));
            db.PurchaseReceipts.Add(receipt);
            db.InventoryEntries.AddRange(lines.Select(x => new InventoryEntry
            {
                ReceiptId = receipt.Id, PurchaseLineId = x.PurchaseLineId,
                ProductId = ordered[x.PurchaseLineId].ProductId, Quantity = x.Quantity
            }));

            // Recepciones parciales cubren primero la asignación; el resto entra libre a almacén.
            var assignedLines = ordered.Values.Where(x => x.AllocatedQuantity > 0 && x.SalesOrderLineId.HasValue)
                .Select(x => x.SalesOrderLineId!.Value).ToArray();
            if (assignedLines.Length > 0)
            {
                var fulfillment = await ReservationEndpoints.WithFulfillment(
                    db.Set<SalesOrderLine>().Where(x => assignedLines.Contains(x.Id)), db).ToDictionaryAsync(x => x.Id, ct);
                foreach (var line in lines)
                {
                    var item = ordered[line.PurchaseLineId];
                    if (item.AllocatedQuantity == 0 || item.SalesOrderLineId is not Guid orderLineId) continue;
                    var orderLine = fulfillment[orderLineId];
                    var previousReceipt = received.GetValueOrDefault(item.Id);
                    var assignedReceipt = Math.Min(line.Quantity, Math.Max(0, item.AllocatedQuantity - previousReceipt));
                    var reserve = Math.Min(assignedReceipt, Math.Max(0, orderLine.Pending - orderLine.Reserved));
                    if (reserve == 0) continue;
                    db.StockReservations.Add(new StockReservation
                    {
                        Id = Guid.NewGuid(), SalesOrderLineId = orderLineId, RecordedById = actor,
                        PreviousQuantity = orderLine.Reserved, Quantity = orderLine.Reserved + reserve
                    });
                }
            }
            await db.SaveChangesAsync(ct);
            await transaction.CommitAsync(ct);
            return Results.Created($"/api/purchases/{purchaseId}/receipts", new ReceiptLink(receipt.Id, receipt.Number));
        }
        catch (Exception ex) when (ex is PostgresException { SqlState: PostgresErrorCodes.SerializationFailure } ||
            ex is DbUpdateException { InnerException: PostgresException { SqlState: PostgresErrorCodes.SerializationFailure } })
        {
            return Conflict("La recepción coincidió con otra operación. Actualiza la compra y vuelve a intentarlo.");
        }
        catch (DbUpdateException ex) when (ex.InnerException is PostgresException
            { SqlState: PostgresErrorCodes.UniqueViolation, ConstraintName: "PK_purchase_receipts" })
        {
            await transaction.RollbackAsync(ct);
        }
        var concurrent = await FindAsync(db, input.Id, ct);
        return concurrent is null ? Conflict("Vuelve a intentar el registro.") : Match(concurrent, purchaseId, reference, quantities);
    }

    internal static Task<Dictionary<Guid, int>> ReceivedAsync(OperationsDbContext db, Guid[] ids, CancellationToken ct) =>
        db.Set<PurchaseReceiptLine>().Where(x => ids.Contains(x.PurchaseLineId)).GroupBy(x => x.PurchaseLineId)
            .Select(x => new { Id = x.Key, Quantity = x.Sum(line => line.Quantity) }).ToDictionaryAsync(x => x.Id, x => x.Quantity, ct);

    private static Task<PurchaseReceipt?> FindAsync(OperationsDbContext db, Guid id, CancellationToken ct) =>
        db.PurchaseReceipts.AsNoTracking().Include(x => x.Lines).SingleOrDefaultAsync(x => x.Id == id, ct);

    private static IResult Match(PurchaseReceipt existing, Guid purchaseId, string? reference, Dictionary<Guid, int> quantities) =>
        existing.PurchaseId == purchaseId && existing.Reference == reference && existing.Lines.Count == quantities.Count &&
        existing.Lines.All(line => quantities.GetValueOrDefault(line.PurchaseLineId) == line.Quantity)
            ? Results.Ok(new ReceiptLink(existing.Id, existing.Number))
            : Conflict("Este intento ya corresponde a otra recepción. Revisa el historial.");

    private static IResult Invalid(string message) => Results.ValidationProblem(new Dictionary<string, string[]> { ["receipt"] = [message] });
    private static IResult Conflict(string message) => Results.Conflict(new { message });
    internal sealed record ReceiptInput(Guid Id, string? Reference, ReceiptLineInput?[]? Lines);
    internal sealed record ReceiptLineInput(Guid PurchaseLineId, int Quantity);
    private sealed record ReceiptLink(Guid Id, long Number);
}
