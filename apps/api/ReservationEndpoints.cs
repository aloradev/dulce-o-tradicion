using System.Data;
using System.Security.Claims;
using DulceTradicion.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace DulceTradicion.Api;

internal static class ReservationEndpoints
{
    internal static void Map(RouteGroupBuilder orders)
    {
        orders.MapGet("/{orderId:guid}/reservations", ListAsync);
        orders.MapPut("/{orderId:guid}/reservations/{lineId:guid}", SaveAsync).AddEndpointFilter(SessionAccess.CheckCsrf);
    }

    private static async Task<IResult> ListAsync(Guid orderId, OperationsDbContext db, CancellationToken ct)
    {
        var order = await db.SalesOrders.AsNoTracking().Include(x => x.Lines).SingleOrDefaultAsync(x => x.Id == orderId, ct);
        if (order is null) return Results.NotFound();
        var lineIds = order.Lines.Select(x => x.Id).ToArray();
        var productIds = order.Lines.Select(x => x.ProductId).Distinct().ToArray();
        var reservations = await db.StockReservations.Where(x => lineIds.Contains(x.SalesOrderLineId))
            .GroupBy(x => x.SalesOrderLineId).Select(x => new { Id = x.Key, Quantity = x.Sum(y => y.Quantity - y.PreviousQuantity) })
            .ToDictionaryAsync(x => x.Id, x => x.Quantity, ct);
        var balances = await InventoryEndpoints.WithBalances(db.Products.AsNoTracking().Where(x => productIds.Contains(x.Id)), db)
            .ToDictionaryAsync(x => x.Id, ct);
        return Results.Ok(order.Lines.OrderBy(x => x.ProductName).ThenBy(x => x.Id).Select(x => new
        {
            x.Id, x.Sku, x.ProductName, Ordered = x.Quantity, Reserved = reservations.GetValueOrDefault(x.Id),
            balances[x.ProductId].Available
        }));
    }

    private static async Task<IResult> SaveAsync(Guid orderId, Guid lineId, ReservationInput input,
        ClaimsPrincipal user, OperationsDbContext db, CancellationToken ct)
    {
        if (!Guid.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier), out var actor)) return Results.Unauthorized();
        if (input.Id == Guid.Empty || input.Expected is null or < 0 or > 100000 || input.Quantity is null or < 0 or > 100000)
            return Invalid("Captura una cantidad entera entre 0 y 100,000.");

        var line = await db.SalesOrders.Where(x => x.Id == orderId).SelectMany(x => x.Lines)
            .AsNoTracking().SingleOrDefaultAsync(x => x.Id == lineId, ct);
        if (line is null) return Results.NotFound();
        if (input.Quantity > line.Quantity) return Invalid("La reserva supera las unidades del pedido.");

        var existing = await db.StockReservations.AsNoTracking().SingleOrDefaultAsync(x => x.Id == input.Id, ct);
        if (existing is not null) return Match(existing, lineId, input);

        // Both the line and product totals participate in the serializable allocation check.
        await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        try
        {
            var current = await db.StockReservations.Where(x => x.SalesOrderLineId == lineId)
                .SumAsync(x => x.Quantity - x.PreviousQuantity, ct);
            if (current != input.Expected) return Changed();
            var difference = input.Quantity.Value - current;
            if (difference == 0) return Results.NoContent();
            if (difference > 0)
            {
                var balance = await InventoryEndpoints.WithBalances(db.Products.Where(x => x.Id == line.ProductId), db)
                    .SingleAsync(ct);
                if (difference > balance.Available) return Invalid("La cantidad adicional supera las unidades disponibles.");
            }
            db.StockReservations.Add(new StockReservation
            {
                Id = input.Id, SalesOrderLineId = lineId, RecordedById = actor,
                PreviousQuantity = current, Quantity = input.Quantity.Value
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
            { SqlState: PostgresErrorCodes.UniqueViolation, ConstraintName: "PK_stock_reservations" })
        {
            await transaction.RollbackAsync(ct);
        }
        var concurrent = await db.StockReservations.AsNoTracking().SingleOrDefaultAsync(x => x.Id == input.Id, ct);
        return concurrent is null ? Changed() : Match(concurrent, lineId, input);
    }

    private static IResult Match(StockReservation existing, Guid lineId, ReservationInput input) =>
        existing.SalesOrderLineId == lineId && existing.PreviousQuantity == input.Expected && existing.Quantity == input.Quantity
            ? Results.NoContent() : Changed();
    private static IResult Changed() =>
        Results.Conflict(new { message = "La reserva cambió. Actualiza las cantidades y vuelve a intentarlo." });
    private static IResult Invalid(string message) =>
        Results.ValidationProblem(new Dictionary<string, string[]> { ["quantity"] = [message] });

    internal sealed record ReservationInput(Guid Id, int? Expected, int? Quantity);
}
