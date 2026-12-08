namespace DulceTradicion.Api;

internal static class BusinessCalendar
{
    private static readonly TimeZoneInfo Cancun = TimeZoneInfo.FindSystemTimeZoneById("America/Cancun");

    internal static DateOnly LocalDate(DateTimeOffset instant) =>
        DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(instant, Cancun).DateTime);

    internal static DateTimeOffset UtcStart(DateOnly date) =>
        new(TimeZoneInfo.ConvertTimeToUtc(date.ToDateTime(TimeOnly.MinValue), Cancun));
}
