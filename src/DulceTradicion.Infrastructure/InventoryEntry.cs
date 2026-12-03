namespace DulceTradicion.Infrastructure;

public sealed class InventoryEntry
{
    public Guid Id { get; init; } = Guid.NewGuid();
    public Guid ProductId { get; init; }
    public Guid ReceiptId { get; init; }
    public PurchaseReceipt Receipt { get; init; } = null!;
    public Guid PurchaseLineId { get; init; }
    public int Quantity { get; init; }
}
