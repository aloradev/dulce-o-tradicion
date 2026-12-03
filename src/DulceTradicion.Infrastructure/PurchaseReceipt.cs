namespace DulceTradicion.Infrastructure;

public sealed class PurchaseReceipt
{
    public Guid Id { get; init; }
    public long Number { get; private set; }
    public Guid PurchaseId { get; init; }
    public Guid ReceivedById { get; init; }
    public string? Reference { get; init; }
    public DateTimeOffset ReceivedAt { get; init; } = DateTimeOffset.UtcNow;
    public List<PurchaseReceiptLine> Lines { get; } = [];
}

public sealed class PurchaseReceiptLine
{
    public Guid PurchaseLineId { get; init; }
    public SupplierPurchaseLine PurchaseLine { get; init; } = null!;
    public int Quantity { get; init; }
}
