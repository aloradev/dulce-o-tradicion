using DulceTradicion.Infrastructure;
using Npgsql;
using Xunit;

namespace DulceTradicion.IntegrationTests;

public class PostgresConnectionSettingsTests
{
    [Fact]
    public void ReadsNeonUrlWithEscapedPasswordAndChannelBinding()
    {
        var value = PostgresConnectionSettings.Normalize(
            "postgresql://tester:test%40%3Bvalue@db.example:5433/sample?sslmode=require&channel_binding=require");
        var settings = new NpgsqlConnectionStringBuilder(value);
        Assert.Equal("test@;value", settings.Password);
        Assert.Equal("db.example", settings.Host);
        Assert.Equal(5433, settings.Port);
        Assert.Equal("sample", settings.Database);
        Assert.Equal(SslMode.VerifyFull, settings.SslMode);
        Assert.Equal("Require", settings["Channel Binding"].ToString());
    }

    [Fact]
    public void KeepsNativeConnectionSettings()
    {
        var value = PostgresConnectionSettings.Normalize("Host=localhost;Database=dulce;SSL Mode=Disable");
        Assert.Equal(SslMode.Disable, new NpgsqlConnectionStringBuilder(value).SslMode);
    }

    [Fact]
    public void RejectsInvalidConfigurationWithoutIncludingInput()
    {
        var error = Assert.Throws<FormatException>(() =>
            PostgresConnectionSettings.Normalize("postgresql://tester:fake@db.example/sample?unexpected=value"));
        Assert.DoesNotContain("fake", error.ToString());
    }
}
