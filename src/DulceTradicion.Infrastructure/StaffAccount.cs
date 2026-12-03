namespace DulceTradicion.Infrastructure;

public enum StaffRole { Admin, Assistant, Purchasing, Delivery }

public sealed class StaffAccount
{
    public Guid Id { get; init; } = Guid.NewGuid();
    public string UserName { get; set; } = "";
    public string NormalizedUserName { get; set; } = "";
    public string? PasswordHash { get; set; }
    public string SecurityStamp { get; set; } = Guid.NewGuid().ToString();
    public Guid Version { get; set; } = Guid.NewGuid();
    public required StaffRole Role { get; init; }
}
