using System.Data;
using System.Security.Claims;
using DulceTradicion.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace DulceTradicion.Api;

internal static class InvoicePaymentEndpoints
{
    internal static void Map(RouteGroupBuilder invoices)
    {
        var group = invoices.MapGroup("/{fiscalId:guid}/payments");
        group.MapGet("", ListAsync);
        group.MapPost("", RegisterAsync).AddEndpointFilter(SessionAccess.CheckCsrf);
    }

    private static async Task<IResult> ListAsync(Guid orderId, Guid fiscalId, int? page, HttpResponse response,
        OperationsDbContext db, CancellationToken ct)
    {
        const int pageSize = 20;
        var current = page ?? 1;
        if (current is < 1 or > int.MaxValue / pageSize) return Results.BadRequest();
        await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.RepeatableRead, ct);
        var invoice = await Invoice(orderId, fiscalId, db).Select(x => new
        {
            x.Total,
            Paid = db.InvoicePayments.Where(payment => payment.FiscalId == x.FiscalId).Sum(payment => payment.Amount)
        }).SingleOrDefaultAsync(ct);
        if (invoice is null) return Results.NotFound();
        var rows = await db.InvoicePayments.Where(x => x.FiscalId == fiscalId)
            .OrderByDescending(x => x.ReceivedOn).ThenByDescending(x => x.Id)
            .Skip((current - 1) * pageSize).Take(pageSize + 1)
            .Select(x => new { x.Id, x.Amount, x.ReceivedOn, x.Reference }).ToListAsync(ct);
        await transaction.CommitAsync(ct);
        response.Headers.CacheControl = "no-store";
        return Results.Ok(new
        {
            items = rows.Take(pageSize).Select(x => new { x.Id, Amount = InvoiceEndpoints.FormatAmount(x.Amount), x.ReceivedOn, x.Reference }),
            balance = InvoiceEndpoints.FormatAmount(invoice.Total - invoice.Paid),
            hasNext = rows.Count > pageSize
        });
    }

    private static async Task<IResult> RegisterAsync(Guid orderId, Guid fiscalId, PaymentInput input,
        ClaimsPrincipal user, OperationsDbContext db, CancellationToken ct)
    {
        if (!Guid.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier), out var actor)) return Results.Unauthorized();
        if (input.Id == Guid.Empty) return Results.BadRequest();
        if (input.Amount <= 0 || input.Amount >= 1_000_000_000_000_000_000m || decimal.Round(input.Amount, 6) != input.Amount)
            return Invalid("amount", "Captura un importe positivo con hasta seis decimales.");
        var today = BusinessCalendar.LocalDate(DateTimeOffset.UtcNow);
        if (input.ReceivedOn is null || input.ReceivedOn > today)
            return Invalid("receivedOn", "Captura la fecha en la que recibiste el pago, hasta el día de hoy.");
        var reference = string.IsNullOrWhiteSpace(input.Reference) ? null : input.Reference.Trim();
        if (reference?.Length > 160) return Invalid("reference", "Captura una referencia de hasta 160 caracteres.");

        try
        {
            // Serializable isolation protects the available balance from simultaneous payments.
            await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
            var total = await Invoice(orderId, fiscalId, db).Select(x => (decimal?)x.Total).SingleOrDefaultAsync(ct);
            if (total is null) return Results.NotFound();
            var existing = await FindAsync(input.Id, db, ct);
            if (existing is not null) return Match(existing, fiscalId, actor, input, reference);
            var paid = await db.InvoicePayments.Where(x => x.FiscalId == fiscalId).SumAsync(x => x.Amount, ct);
            if (input.Amount > total.Value - paid)
                return Conflict("El importe supera el saldo pendiente. Revisa los cobros registrados.");

            db.InvoicePayments.Add(new InvoicePayment
            {
                Id = input.Id, FiscalId = fiscalId, Amount = input.Amount,
                ReceivedOn = input.ReceivedOn.Value, Reference = reference, RecordedById = actor
            });
            await db.SaveChangesAsync(ct);
            await transaction.CommitAsync(ct);
            return Results.Created($"/api/orders/{orderId}/invoices/{fiscalId}/payments", new { input.Id });
        }
        catch (Exception ex) when (ex is PostgresException { SqlState: PostgresErrorCodes.SerializationFailure } ||
            ex is DbUpdateException { InnerException: PostgresException { SqlState: PostgresErrorCodes.SerializationFailure } or
                PostgresException { SqlState: PostgresErrorCodes.UniqueViolation, ConstraintName: "PK_invoice_payments" } })
        {
            var concurrent = await FindAsync(input.Id, db, ct);
            return concurrent is null ? Conflict("Se registró otro cobro al mismo tiempo. Consulta el saldo vigente.")
                : Match(concurrent, fiscalId, actor, input, reference);
        }
    }

    private static IQueryable<OrderInvoice> Invoice(Guid orderId, Guid fiscalId, OperationsDbContext db) =>
        db.OrderInvoices.Where(x => x.FiscalId == fiscalId && x.SalesOrderId == orderId);

    private static Task<InvoicePayment?> FindAsync(Guid id, OperationsDbContext db, CancellationToken ct) =>
        db.InvoicePayments.AsNoTracking().SingleOrDefaultAsync(x => x.Id == id, ct);

    private static IResult Match(InvoicePayment payment, Guid fiscalId, Guid actor, PaymentInput input, string? reference) =>
        payment.FiscalId == fiscalId && payment.RecordedById == actor && payment.Amount == input.Amount &&
        payment.ReceivedOn == input.ReceivedOn && payment.Reference == reference
            ? Results.Ok(new { payment.Id })
            : Conflict("Este intento ya corresponde a otro cobro. Consulta el historial.");

    private static IResult Invalid(string field, string message) =>
        Results.ValidationProblem(new Dictionary<string, string[]> { [field] = [message] });

    private static IResult Conflict(string message) => Results.Conflict(new { message });

    internal sealed record PaymentInput(Guid Id, decimal Amount, DateOnly? ReceivedOn, string? Reference);
}
