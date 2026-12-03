using Npgsql;

namespace DulceTradicion.Infrastructure;

public static class PostgresConnectionSettings
{
    public static string Normalize(string value)
    {
        try
        {
            value = value.Trim();
            if (!value.StartsWith("postgresql://", StringComparison.OrdinalIgnoreCase) &&
                !value.StartsWith("postgres://", StringComparison.OrdinalIgnoreCase))
                return new NpgsqlConnectionStringBuilder(value).ConnectionString;

            var uri = new Uri(value);
            var credentials = uri.UserInfo.Split(':', 2);
            var path = uri.AbsolutePath;
            if (credentials.Length != 2 || credentials.Any(string.IsNullOrEmpty) || uri.Host.Length == 0 ||
                path.Length < 2 || path[1..].Contains('/') || uri.Fragment.Length > 0)
                throw InvalidSettings();

            var settings = new NpgsqlConnectionStringBuilder
            {
                Host = uri.Host,
                Port = uri.Port < 0 ? 5432 : uri.Port,
                Database = Uri.UnescapeDataString(path[1..]),
                Username = Uri.UnescapeDataString(credentials[0]),
                Password = Uri.UnescapeDataString(credentials[1]),
                SslMode = SslMode.VerifyFull
            };
            foreach (var parameter in uri.Query.TrimStart('?').Split('&', StringSplitOptions.RemoveEmptyEntries))
            {
                var pair = parameter.Split('=', 2);
                if (pair.Length != 2) throw InvalidSettings();
                switch (pair[0].ToLowerInvariant())
                {
                    case "sslmode" when pair[1] is "require" or "verify-full":
                        break; // Both use certificate and hostname verification for cloud URLs.
                    case "channel_binding":
                        settings["Channel Binding"] = Uri.UnescapeDataString(pair[1]);
                        break;
                    default:
                        throw InvalidSettings();
                }
            }
            return settings.ConnectionString;
        }
        catch (Exception ex) when (ex is ArgumentException or FormatException or OverflowException or KeyNotFoundException)
        {
            // Parser exception messages can include the entire input, including credentials.
            throw InvalidSettings();
        }
    }

    private static FormatException InvalidSettings() => new("Invalid PostgreSQL connection settings.");
}
