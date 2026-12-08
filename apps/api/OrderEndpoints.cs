using DulceTradicion.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace DulceTradicion.Api;

internal static class OrderEndpoints
{
    internal static void MapOrders(this WebApplication app)
    {
        var orders = app.MapGroup("/api/orders").RequireAuthorization(nameof(StaffRole.Admin));
        orders.MapGet("", ListAsync);
        orders.MapGet("/{id:guid}", GetAsync);
        orders.MapPost("", CreateDirectAsync).AddEndpointFilter(SessionAccess.CheckCsrf);
        orders.MapPost("/from-quote/{quoteId:guid}", CreateFromQuoteAsync).AddEndpointFilter(SessionAccess.CheckCsrf);
        ReservationEndpoints.Map(orders);
        InvoiceEndpoints.Map(orders);
        OrderFinancialEndpoints.Map(orders);
    }

    private static async Task<IResult> ListAsync(int? page, string? search, OperationsDbContext db, CancellationToken ct)
    {
        const int pageSize = 20;
        var currentPage = page ?? 1;
        if (currentPage is < 1 or > int.MaxValue / pageSize || search?.Length > 160) return Results.BadRequest();
        var rows = await SearchOrders(db.SalesOrders.AsNoTracking(), search)
            .OrderByDescending(x => x.Number).Skip((currentPage - 1) * pageSize).Take(pageSize + 1)
            .Select(x => new { x.Id, x.Number, x.CustomerName, x.CustomerReference, x.CreatedAt,
                Subtotal = x.Lines.Sum(line => line.Quantity * line.UnitPrice) }).ToListAsync(ct);
        return Results.Ok(new { items = rows.Take(pageSize), hasNext = rows.Count > pageSize });
    }

    internal static IQueryable<SalesOrder> SearchOrders(IQueryable<SalesOrder> query, string? search)
    {
        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim();
            var like = "%" + term.Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_") + "%";
            var number = long.TryParse(term, out var parsed) ? parsed : 0;
            query = query.Where(x => x.Number == number || EF.Functions.ILike(x.CustomerName, like, "\\") ||
                (x.CustomerReference != null && EF.Functions.ILike(x.CustomerReference, like, "\\")));
        }
        return query;
    }

    private static async Task<IResult> GetAsync(Guid id, OperationsDbContext db, CancellationToken ct)
    {
        var order = await db.SalesOrders.AsNoTracking().Include(x => x.Lines).SingleOrDefaultAsync(x => x.Id == id, ct);
        if (order is null) return Results.NotFound();
        var quoteNumber = await db.SalesQuotes.Where(x => x.Id == order.QuoteId).Select(x => (long?)x.Number).SingleOrDefaultAsync(ct);
        return Results.Ok(new
        {
            order.Id, order.Number, order.CustomerName, order.CustomerReference, order.CreatedAt, QuoteNumber = quoteNumber,
            Lines = order.Lines.OrderBy(x => x.ProductName).ThenBy(x => x.ProductId)
                .Select(x => new { x.ProductId, x.ProductName, x.Sku, x.Quantity, x.UnitPrice }),
            Subtotal = order.Lines.Sum(x => x.Quantity * x.UnitPrice)
        });
    }

    private static async Task<IResult> CreateFromQuoteAsync(Guid quoteId, OrderInput input, OperationsDbContext db, CancellationToken ct)
    {
        var reference = string.IsNullOrWhiteSpace(input.CustomerReference) ? null : input.CustomerReference.Trim();
        if (reference?.Length > 160)
            return Results.ValidationProblem(new Dictionary<string, string[]> { ["customerReference"] = ["Captura una referencia de hasta 160 caracteres."] });
        var existing = await FindByQuoteAsync(quoteId, db, ct);
        if (existing is not null) return Results.Ok(existing);
        var quote = await db.SalesQuotes.AsNoTracking().Include(x => x.Lines).SingleOrDefaultAsync(x => x.Id == quoteId, ct);
        if (quote is null) return Results.NotFound();
        if (!quote.ConfirmedAt.HasValue || quote.Lines.Count == 0)
            return Results.Conflict(new { message = "Confirma la cotización antes de generar el pedido." });
        var order = new SalesOrder
        {
            QuoteId = quote.Id, CustomerId = quote.CustomerId,
            CustomerName = quote.CustomerName, CustomerReference = reference
        };
        order.Lines.AddRange(quote.Lines.Select(line => new SalesOrderLine
        {
            ProductId = line.ProductId, Sku = line.Sku, ProductName = line.ProductName,
            Quantity = line.Quantity, UnitPrice = line.UnitPrice
        }));
        db.SalesOrders.Add(order);
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateException error) when (error.InnerException is PostgresException
            { SqlState: PostgresErrorCodes.UniqueViolation, ConstraintName: "IX_sales_orders_QuoteId" })
        {
            var concurrent = await FindByQuoteAsync(quoteId, db, ct);
            if (concurrent is null) throw;
            return Results.Ok(concurrent);
        }
        return Results.Created($"/api/orders/{order.Id}", new OrderLink(order.Id, order.Number));
    }

    private static Task<OrderLink?> FindByQuoteAsync(Guid quoteId, OperationsDbContext db, CancellationToken ct) =>
        db.SalesOrders.AsNoTracking().Where(x => x.QuoteId == quoteId)
            .Select(x => new OrderLink(x.Id, x.Number)).SingleOrDefaultAsync(ct);

    private static async Task<IResult> CreateDirectAsync(DirectOrderInput input, OperationsDbContext db, CancellationToken ct)
    {
        var reference = string.IsNullOrWhiteSpace(input.CustomerReference) ? null : input.CustomerReference.Trim();
        if (input.Id == Guid.Empty || input.CustomerId == Guid.Empty) return Invalid("customerId", "Selecciona un cliente para el pedido.");
        if (reference?.Length > 160) return Invalid("customerReference", "Captura una referencia de hasta 160 caracteres.");
        if (input.Lines is not { Length: >= 1 and <= 100 } ||
            input.Lines.Any(line => line is null || line.ProductId == Guid.Empty ||
                line.Quantity is < 1 or > 100000 || line.UnitPrice <= 0))
            return Invalid("lines", "Agrega entre 1 y 100 partidas con cantidades enteras de 1 a 100,000 y su precio vigente.");
        var validLines = input.Lines.Select(line => line!).ToArray();
        if (validLines.Select(line => line.ProductId).Distinct().Count() != validLines.Length)
            return Invalid("lines", "Incluye cada producto en una sola partida.");
        var lines = validLines.ToDictionary(line => line.ProductId);

        var existing = await FindDirectAsync(input.Id, db, ct);
        if (existing is not null) return MatchExisting(existing, input.CustomerId, reference, lines);
        var customer = await db.Customers.AsNoTracking().Where(x => x.Id == input.CustomerId && x.Active)
            .Select(x => x.TradeName ?? x.LegalName).SingleOrDefaultAsync(ct);
        if (customer is null) return Invalid("customerId", "Selecciona un cliente activo.");

        var productIds = lines.Keys.ToArray();
        var prices = await db.ClientPrices.AsNoTracking()
            .Where(x => x.CustomerId == input.CustomerId && x.Product.Active && productIds.Contains(x.ProductId))
            .Select(x => new { x.ProductId, x.Product.Sku, x.Product.Name, x.UnitPrice }).ToListAsync(ct);
        if (prices.Count != lines.Count)
            return Invalid("lines", "Selecciona productos activos con un precio asignado al cliente.");
        if (prices.Any(price => price.UnitPrice != lines[price.ProductId].UnitPrice))
            return Results.Conflict(new { message = "Cambió el precio de una partida. Quita el producto y vuelve a agregarlo para revisar el precio vigente." });
        var order = new SalesOrder
        {
            Id = input.Id, CustomerId = input.CustomerId, CustomerName = customer, CustomerReference = reference
        };
        order.Lines.AddRange(prices.Select(price => new SalesOrderLine
        {
            ProductId = price.ProductId, Sku = price.Sku, ProductName = price.Name,
            UnitPrice = price.UnitPrice, Quantity = lines[price.ProductId].Quantity
        }));
        db.Add(order);
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateException error) when (error.InnerException is PostgresException
            { SqlState: PostgresErrorCodes.UniqueViolation, ConstraintName: "PK_sales_orders" })
        {
            var concurrent = await FindDirectAsync(input.Id, db, ct);
            if (concurrent is null) throw;
            return MatchExisting(concurrent, input.CustomerId, reference, lines);
        }
        return Results.Created($"/api/orders/{order.Id}", new OrderLink(order.Id, order.Number));
    }

    private static Task<SalesOrder?> FindDirectAsync(Guid id, OperationsDbContext db, CancellationToken ct) =>
        db.SalesOrders.AsNoTracking().Include(x => x.Lines).SingleOrDefaultAsync(x => x.Id == id, ct);

    private static IResult MatchExisting(SalesOrder order, Guid customerId, string? reference, Dictionary<Guid, DirectLine> lines) =>
        order.QuoteId is null && order.CustomerId == customerId && order.CustomerReference == reference &&
        order.Lines.Count == lines.Count && order.Lines.All(line => lines.TryGetValue(line.ProductId, out var request) &&
            request.Quantity == line.Quantity && request.UnitPrice == line.UnitPrice)
            ? Results.Ok(new OrderLink(order.Id, order.Number))
            : Results.Conflict(new { message = "Este intento ya está ligado a otro pedido. Revisa la lista antes de iniciar uno nuevo." });

    private static IResult Invalid(string field, string message) =>
        Results.ValidationProblem(new Dictionary<string, string[]> { [field] = [message] });

    internal sealed record OrderInput(string? CustomerReference);
    internal sealed record DirectOrderInput(Guid Id, Guid CustomerId, string? CustomerReference, DirectLine?[]? Lines);
    internal sealed record DirectLine(Guid ProductId, int Quantity, decimal UnitPrice);
    private sealed record OrderLink(Guid Id, long Number);
}
