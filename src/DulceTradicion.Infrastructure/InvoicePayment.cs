namespace DulceTradicion.Infrastructure;

public sealed class InvoicePayment
{
    public Guid Id { get; init; }
    public Guid FiscalId { get; init; }
    public OrderInvoice Invoice { get; init; } = null!;
    public decimal Amount { get; init; }
    public DateOnly ReceivedOn { get; init; }
    public string? Reference { get; init; }
    public Guid RecordedById { get; init; }
    public DateTimeOffset RecordedAt { get; init; } = DateTimeOffset.UtcNow;
}
