using DulceTradicion.Infrastructure;
using Microsoft.EntityFrameworkCore;
using static DulceTradicion.Api.InvoiceEndpoints;

namespace DulceTradicion.Api;

internal static class OrderFinancialEndpoints
{
    internal static void Map(RouteGroupBuilder orders) =>
        orders.MapGet("/{orderId:guid}/financial-summary", GetAsync);

    private static async Task<IResult> GetAsync(Guid orderId, HttpResponse response, OperationsDbContext db, CancellationToken ct)
    {
        var summary = await db.SalesOrders.Where(order => order.Id == orderId).Select(order => new
        {
            SalesSubtotal = order.Lines.Sum(line => line.Quantity * line.UnitPrice),
            Purchases = db.SupplierPurchases.Where(purchase => purchase.SalesOrderId == order.Id)
                .SelectMany(purchase => purchase.Lines).Sum(line => line.AllocatedQuantity * line.UnitCost),
            Received = db.SupplierPurchases.Where(purchase => purchase.SalesOrderId == order.Id)
                .SelectMany(purchase => purchase.Lines)
                .Sum(line => Math.Min(line.AllocatedQuantity, db.Set<PurchaseReceiptLine>()
                    .Where(receipt => receipt.PurchaseLineId == line.Id).Sum(receipt => receipt.Quantity)) * line.UnitCost),
            Invoiced = db.OrderInvoices.Where(invoice => invoice.SalesOrderId == order.Id).Sum(invoice => invoice.Total),
            Collected = db.InvoicePayments.Where(payment => payment.Invoice.SalesOrderId == order.Id).Sum(payment => payment.Amount)
        }).SingleOrDefaultAsync(ct);
        if (summary is null) return Results.NotFound();

        response.Headers.CacheControl = "no-store";
        return Results.Ok(new
        {
            SalesSubtotal = FormatAmount(summary.SalesSubtotal),
            PurchaseSubtotal = FormatAmount(summary.Purchases),
            ReceivedPurchaseSubtotal = FormatAmount(summary.Received),
            PendingPurchaseSubtotal = FormatAmount(summary.Purchases - summary.Received),
            Invoiced = FormatAmount(summary.Invoiced),
            Collected = FormatAmount(summary.Collected),
            Receivable = FormatAmount(summary.Invoiced - summary.Collected)
        });
    }
}
