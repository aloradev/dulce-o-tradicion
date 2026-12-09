using System.Data;
using System.Security.Claims;
using DulceTradicion.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace DulceTradicion.Api;

internal static class DeliveryEndpoints
{
    private const int PageSize = 20;

    internal static void MapDeliveries(this WebApplication app)
    {
        var group = app.MapGroup("/api/delivery-orders")
            .RequireAuthorization(policy => policy.RequireRole(nameof(StaffRole.Admin), nameof(StaffRole.Delivery)));
        group.MapGet("", ListOrdersAsync);
        group.MapGet("/{orderId:guid}", GetOrderAsync);
        group.MapGet("/{orderId:guid}/deliveries", ListAsync);
        group.MapPost("/{orderId:guid}/deliveries", RegisterAsync).AddEndpointFilter(SessionAccess.CheckCsrf);
        DeliveryIncidentEndpoints.Map(group);
    }

    private static async Task<IResult> ListOrdersAsync(int? page, string? search, string? status,
        OperationsDbContext db, CancellationToken ct)
    {
        var current = page ?? 1;
        if (current is < 1 or > int.MaxValue / PageSize || search?.Length > 160 ||
            status is not (null or "pending" or "complete" or "all")) return Results.BadRequest();
        var query = OrderEndpoints.SearchOrders(db.SalesOrders.AsNoTracking(), search)
            .Select(x => new
            {
                x.Id, x.Number, x.CustomerName, x.CustomerReference, x.CreatedAt,
                Pending = x.Lines.Sum(line => (long)line.Quantity) -
                    db.OrderDeliveryLines.Where(line => line.Delivery.SalesOrderId == x.Id).Sum(line => (long)line.Quantity)
            });
        query = status switch
        {
            "pending" => query.Where(x => x.Pending > 0),
            "complete" => query.Where(x => x.Pending == 0),
            _ => query
        };
        var sorted = status == "pending" ? query.OrderBy(x => x.Number) : query.OrderByDescending(x => x.Number);
        var rows = await sorted.Skip((current - 1) * PageSize).Take(PageSize + 1).ToListAsync(ct);
        return Results.Ok(new { items = rows.Take(PageSize), hasNext = rows.Count > PageSize });
    }

    private static async Task<IResult> GetOrderAsync(Guid orderId, OperationsDbContext db, CancellationToken ct)
    {
        var order = await db.SalesOrders.Where(x => x.Id == orderId)
            .Select(x => new { x.Id, x.Number, x.CustomerName, x.CustomerReference, x.CreatedAt }).SingleOrDefaultAsync(ct);
        return order is null ? Results.NotFound() : Results.Ok(order);
    }

    private static async Task<IResult> ListAsync(Guid orderId, int? page, OperationsDbContext db, CancellationToken ct)
    {
        var current = page ?? 1;
        if (current is < 1 or > int.MaxValue / PageSize) return Results.BadRequest();
        if (!await db.SalesOrders.AnyAsync(x => x.Id == orderId, ct)) return Results.NotFound();
        var lines = await ReservationEndpoints.WithFulfillment(
            OrderLines(orderId, db).OrderBy(x => x.ProductName).ThenBy(x => x.Id), db).ToListAsync(ct);
        var productIds = lines.Select(x => x.ProductId).Distinct().ToArray();
        var balances = await InventoryEndpoints.WithBalances(db.Products.Where(x => productIds.Contains(x.Id)), db)
            .ToDictionaryAsync(x => x.Id, ct);
        var rows = await db.OrderDeliveries.AsNoTracking().Where(x => x.SalesOrderId == orderId)
            .OrderByDescending(x => x.Number).Skip((current - 1) * PageSize).Take(PageSize + 1)
            .Select(x => new
            {
                x.Id, x.Number, x.DeliveredAt, x.Recipient, x.Notes,
                Lines = x.Lines.OrderBy(y => y.SalesOrderLine.ProductName).ThenBy(y => y.SalesOrderLineId)
                    .Select(y => new { y.SalesOrderLineId, y.SalesOrderLine.Sku, y.SalesOrderLine.ProductName, y.Quantity }).ToList()
            }).ToListAsync(ct);
        return Results.Ok(new
        {
            lines = lines.Select(x => new
            {
                x.Id, x.Sku, x.ProductName, x.Ordered, x.Delivered, x.Pending, x.Reserved,
                Deliverable = Math.Max(0, Math.Min(Math.Min(x.Pending,
                    x.Reserved + balances[x.ProductId].Available), balances[x.ProductId].Quantity))
            }),
            items = rows.Take(PageSize), hasNext = rows.Count > PageSize
        });
    }

    private static async Task<IResult> RegisterAsync(Guid orderId, DeliveryInput input, ClaimsPrincipal user,
        OperationsDbContext db, CancellationToken ct)
    {
        if (!Guid.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier), out var actor)) return Results.Unauthorized();
        var recipient = input.Recipient?.Trim();
        var notes = string.IsNullOrWhiteSpace(input.Notes) ? null : input.Notes.Trim();
        if (string.IsNullOrEmpty(recipient) || recipient.Length > 160)
            return Invalid("recipient", "Captura quién recibió la entrega con un máximo de 160 caracteres.");
        if (notes?.Length > 500) return Invalid("notes", "Captura observaciones de hasta 500 caracteres.");
        if (input.Id == Guid.Empty || input.Lines is not { Length: >= 1 and <= 100 } ||
            input.Lines.Any(x => x is null || x.SalesOrderLineId == Guid.Empty || x.Quantity is < 1 or > 100000))
            return Invalid("lines", "Agrega partidas con cantidades enteras de 1 a 100,000.");
        var lines = input.Lines.Select(x => x!).ToArray();
        if (lines.Select(x => x.SalesOrderLineId).Distinct().Count() != lines.Length)
            return Invalid("lines", "Registra cada partida una sola vez.");
        var quantities = lines.ToDictionary(x => x.SalesOrderLineId, x => x.Quantity);
        var existing = await FindAsync(db, input.Id, ct);
        if (existing is not null) return Match(existing, orderId, recipient, notes, quantities);

        // The delivery lines are the stock exit and the consumption of the order's reservation.
        try
        {
            await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
            if (!await db.SalesOrders.AnyAsync(x => x.Id == orderId, ct)) return Results.NotFound();
            var ids = quantities.Keys.ToArray();
            var fulfillment = await ReservationEndpoints.WithFulfillment(
                OrderLines(orderId, db).Where(x => ids.Contains(x.Id)), db).ToListAsync(ct);
            if (fulfillment.Count != ids.Length) return Invalid("lines", "Selecciona partidas de este pedido.");
            if (fulfillment.Any(x => quantities[x.Id] > x.Pending))
                return Conflict("Una cantidad supera lo pendiente de entregar. Consulta los saldos vigentes.");

            var requested = fulfillment.GroupBy(x => x.ProductId)
                .ToDictionary(x => x.Key, x => x.Sum(line => quantities[line.Id]));
            var additional = fulfillment.GroupBy(x => x.ProductId)
                .ToDictionary(x => x.Key, x => x.Sum(line => Math.Max(0, quantities[line.Id] - line.Reserved)));
            var productIds = requested.Keys.ToArray();
            var balances = await InventoryEndpoints.WithBalances(db.Products.Where(x => productIds.Contains(x.Id)), db)
                .ToListAsync(ct);
            if (balances.Any(x => requested[x.Id] > x.Quantity))
                return Conflict("Las existencias físicas no alcanzan para esta entrega. Consulta a almacén.");
            if (balances.Any(x => additional[x.Id] > x.Available))
                return Conflict("No hay suficientes unidades libres para entregar sin afectar reservas de otros pedidos.");

            foreach (var line in fulfillment)
            {
                if (quantities[line.Id] <= line.Reserved) continue;
                db.StockReservations.Add(new StockReservation
                {
                    Id = Guid.NewGuid(), SalesOrderLineId = line.Id, RecordedById = actor,
                    PreviousQuantity = line.Reserved, Quantity = quantities[line.Id]
                });
            }

            var delivery = new OrderDelivery
            {
                Id = input.Id, SalesOrderId = orderId, RecordedById = actor, Recipient = recipient, Notes = notes
            };
            delivery.Lines.AddRange(lines.Select(x => new OrderDeliveryLine
            {
                SalesOrderLineId = x.SalesOrderLineId, Quantity = x.Quantity
            }));
            db.OrderDeliveries.Add(delivery);
            await db.SaveChangesAsync(ct);
            await transaction.CommitAsync(ct);
            return Results.Created($"/api/delivery-orders/{orderId}/deliveries", new DeliveryLink(delivery.Id, delivery.Number));
        }
        catch (Exception ex) when (ex is PostgresException { SqlState: PostgresErrorCodes.SerializationFailure } ||
            ex is DbUpdateException { InnerException: PostgresException { SqlState: PostgresErrorCodes.SerializationFailure } or
                PostgresException { SqlState: PostgresErrorCodes.UniqueViolation, ConstraintName: "PK_order_deliveries" } })
        {
            var concurrent = await FindAsync(db, input.Id, ct);
            return concurrent is null ? Conflict("Otra operación actualizó el pedido o el inventario. Consulta los saldos vigentes.")
                : Match(concurrent, orderId, recipient, notes, quantities);
        }
    }

    private static IQueryable<SalesOrderLine> OrderLines(Guid orderId, OperationsDbContext db) =>
        db.SalesOrders.Where(x => x.Id == orderId).SelectMany(x => x.Lines);

    private static Task<OrderDelivery?> FindAsync(OperationsDbContext db, Guid id, CancellationToken ct) =>
        db.OrderDeliveries.AsNoTracking().Include(x => x.Lines).SingleOrDefaultAsync(x => x.Id == id, ct);

    private static IResult Match(OrderDelivery delivery, Guid orderId, string recipient, string? notes, Dictionary<Guid, int> quantities) =>
        delivery.SalesOrderId == orderId && delivery.Recipient == recipient && delivery.Notes == notes &&
        delivery.Lines.Count == quantities.Count && delivery.Lines.All(x => quantities.GetValueOrDefault(x.SalesOrderLineId) == x.Quantity)
            ? Results.Ok(new DeliveryLink(delivery.Id, delivery.Number))
            : Conflict("Este intento ya corresponde a otra entrega. Consulta el historial.");

    private static IResult Invalid(string field, string message) =>
        Results.ValidationProblem(new Dictionary<string, string[]> { [field] = [message] });

    private static IResult Conflict(string message) => Results.Conflict(new { message });

    internal sealed record DeliveryInput(Guid Id, string? Recipient, string? Notes, DeliveryLineInput?[]? Lines);
    internal sealed record DeliveryLineInput(Guid SalesOrderLineId, int Quantity);
    private sealed record DeliveryLink(Guid Id, long Number);
}
