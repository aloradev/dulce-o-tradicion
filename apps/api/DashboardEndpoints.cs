using System.Data;
using DulceTradicion.Infrastructure;
using Microsoft.EntityFrameworkCore;
using static DulceTradicion.Api.InvoiceEndpoints;

namespace DulceTradicion.Api;

internal static class DashboardEndpoints
{
    internal static void MapDashboard(this WebApplication app) =>
        app.MapGet("/api/dashboard", GetAsync).RequireAuthorization(nameof(StaffRole.Admin));

    private static async Task<IResult> GetAsync(int? days, HttpResponse response, OperationsDbContext db, CancellationToken ct)
    {
        var length = days ?? 30;
        if (length is not (7 or 30 or 90)) return Results.BadRequest();

        var today = BusinessCalendar.LocalDate(DateTimeOffset.UtcNow);
        var from = today.AddDays(1 - length);
        var until = today.AddDays(1);
        var fromUtc = BusinessCalendar.UtcStart(from);
        var untilUtc = BusinessCalendar.UtcStart(until);
        var fromIssued = from.ToDateTime(TimeOnly.MinValue);
        var untilIssued = until.ToDateTime(TimeOnly.MinValue);

        // Read the activity and the queue from one snapshot while deliveries and payments are recorded.
        await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.RepeatableRead, ct);
        var orders = await db.SalesOrders.CountAsync(x => x.CreatedAt >= fromUtc && x.CreatedAt < untilUtc, ct);
        var deliveries = await db.OrderDeliveries.CountAsync(x => x.DeliveredAt >= fromUtc && x.DeliveredAt < untilUtc, ct);
        var invoiced = await db.OrderInvoices.Where(x => x.IssuedAt >= fromIssued && x.IssuedAt < untilIssued)
            .SumAsync(x => x.Total, ct);
        var collected = await db.InvoicePayments.Where(x => x.ReceivedOn >= from && x.ReceivedOn < until)
            .SumAsync(x => x.Amount, ct);
        var totalInvoiced = await db.OrderInvoices.SumAsync(x => x.Total, ct);
        var totalCollected = await db.InvoicePayments.SumAsync(x => x.Amount, ct);

        var pending = db.SalesOrders.Where(order => order.Lines.Any(line => line.Quantity >
            db.OrderDeliveryLines.Where(x => x.SalesOrderLineId == line.Id).Sum(x => x.Quantity)));
        var ordersPending = await pending.CountAsync(ct);
        var oldest = await pending.OrderBy(x => x.CreatedAt).ThenBy(x => x.Number).Take(5)
            .Select(x => new { x.Id, x.Number, x.CustomerName, x.CreatedAt }).ToListAsync(ct);
        await transaction.CommitAsync(ct);

        response.Headers.CacheControl = "no-store";
        return Results.Ok(new
        {
            from,
            through = today,
            activity = new { orders, deliveries, invoiced = FormatAmount(invoiced), collected = FormatAmount(collected) },
            current = new { ordersPending, receivables = FormatAmount(totalInvoiced - totalCollected) },
            pendingOrders = oldest,
        });
    }
}
