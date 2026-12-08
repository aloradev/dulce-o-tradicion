namespace DulceTradicion.Infrastructure;

public sealed class OrderDelivery
{
    public Guid Id { get; init; }
    public long Number { get; private set; }
    public Guid SalesOrderId { get; init; }
    public SalesOrder SalesOrder { get; init; } = null!;
    public Guid RecordedById { get; init; }
    public DateTimeOffset DeliveredAt { get; init; } = DateTimeOffset.UtcNow;
    public string Recipient { get; init; } = "";
    public string? Notes { get; init; }
    public List<OrderDeliveryLine> Lines { get; } = [];
}

public sealed class OrderDeliveryLine
{
    public Guid DeliveryId { get; init; }
    public OrderDelivery Delivery { get; init; } = null!;
    public Guid SalesOrderLineId { get; init; }
    public SalesOrderLine SalesOrderLine { get; init; } = null!;
    public int Quantity { get; init; }
}
