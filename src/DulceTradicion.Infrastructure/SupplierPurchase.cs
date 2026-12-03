namespace DulceTradicion.Infrastructure;

public sealed class SupplierPurchase
{
    public Guid Id { get; init; }
    public long Number { get; private set; }
    public Guid SupplierId { get; init; }
    public string SupplierName { get; init; } = "";
    public Guid SalesOrderId { get; init; }
    public SalesOrder SalesOrder { get; init; } = null!;
    public string? SupplierReference { get; init; }
    public DateTimeOffset CreatedAt { get; init; } = DateTimeOffset.UtcNow;
    public List<SupplierPurchaseLine> Lines { get; } = [];
}

public sealed class SupplierPurchaseLine
{
    public Guid Id { get; init; } = Guid.NewGuid();
    public Guid SalesOrderLineId { get; init; }
    public SalesOrderLine SalesOrderLine { get; init; } = null!;
    public int Quantity { get; init; }
    public decimal UnitCost { get; init; }
}
