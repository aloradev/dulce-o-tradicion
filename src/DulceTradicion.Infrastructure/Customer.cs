namespace DulceTradicion.Infrastructure;

public sealed class Customer
{
    public Guid Id { get; init; } = Guid.NewGuid();
    public string LegalName { get; set; } = "";
    public string? TradeName { get; set; }
    public string? TaxId { get; set; }
    public string? Contact { get; set; }
    public string? Address { get; set; }
    public int? CreditDays { get; set; }
    public bool Active { get; set; }
    public Guid Version { get; set; } = Guid.NewGuid();
}
