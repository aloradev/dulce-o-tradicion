namespace DulceTradicion.Infrastructure;

public sealed class OrderInvoice
{
    public Guid FiscalId { get; init; }
    public Guid SalesOrderId { get; init; }
    public Guid ImportedById { get; init; }
    public DateTimeOffset ImportedAt { get; init; } = DateTimeOffset.UtcNow;
    public DateTime IssuedAt { get; init; }
    public string IssuerTaxId { get; init; } = "";
    public string ReceiverTaxId { get; init; } = "";
    public string? Series { get; init; }
    public string? Folio { get; init; }
    public decimal Subtotal { get; init; }
    public decimal Total { get; init; }
    public string ContentHash { get; init; } = "";
    public byte[] Xml { get; init; } = [];
}
