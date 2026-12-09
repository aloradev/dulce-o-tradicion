using System.Text;
using System.Xml;
using DulceTradicion.Application;
using Xunit;

namespace DulceTradicion.IntegrationTests;

public class CfdiInvoiceTests
{
    private const string Sample = """
        <f:Comprobante xmlns:f="http://www.sat.gob.mx/cfd/4" xmlns:t="http://www.sat.gob.mx/TimbreFiscalDigital"
          Version="4.0" TipoDeComprobante="I" Moneda="MXN" Fecha="2026-12-08T12:00:00"
          Serie="A" Folio="123" Sello="AAAA" SubTotal="100.123456" Total="116.00">
          <f:Emisor Rfc="AAA010101AAA" />
          <f:Receptor Rfc="XAXX010101000" />
          <f:Complemento>
            <t:TimbreFiscalDigital Version="1.1" UUID="28FB9E15-2992-440E-A41D-600DA6568796"
              FechaTimbrado="2026-12-08T11:00:01" SelloCFD="AAAA" SelloSAT="BBBB" />
          </f:Complemento>
        </f:Comprobante>
        """;

    [Fact]
    public void ReadsMexicanIncomeInvoiceByNamespaceAndPreservesAmountsAndLocalTime()
    {
        var invoice = Parse(Sample);
        Assert.Equal(Guid.Parse("28fb9e15-2992-440e-a41d-600da6568796"), invoice.FiscalId);
        Assert.Equal("XAXX010101000", invoice.ReceiverTaxId);
        Assert.Equal(DateTimeKind.Unspecified, invoice.IssuedAt.Kind);
        Assert.Equal(12, invoice.IssuedAt.Hour);
        Assert.Equal(100.123456m, invoice.Subtotal);
        Assert.Equal(116m, invoice.Total);
    }

    [Theory]
    [InlineData("f:Comprobante", "f:Otro", "no contiene un comprobante CFDI")]
    [InlineData("http://www.sat.gob.mx/cfd/4", "urn:not-cfdi", "formato CFDI 4.0")]
    [InlineData("Version=\"4.0\"", "Version=\"3.3\"", "formato CFDI 4.0")]
    [InlineData("TipoDeComprobante=\"I\" Moneda=\"MXN\"", "TipoDeComprobante=\"P\" Moneda=\"XXX\"", "ingreso (tipo I)")]
    [InlineData("Moneda=\"MXN\"", "Moneda=\"USD\"", "pesos mexicanos (MXN)")]
    public void ExplainsWhyAnInvoiceFormatIsUnsupported(string supported, string altered, string expectedMessage)
    {
        var xml = Sample.Replace(supported, altered, StringComparison.Ordinal);
        var exception = Assert.Throws<FormatException>(() => Parse(xml));
        Assert.Contains(expectedMessage, exception.Message);
    }

    [Theory]
    [InlineData("XAXX010101000", "INVALIDRFC00")]
    [InlineData("28FB9E15-2992-440E-A41D-600DA6568796", "00000000-0000-0000-0000-000000000000")]
    [InlineData("SelloCFD=\"AAAA\"", "SelloCFD=\"CCCC\"")]
    [InlineData("100.123456", "100.1234567")]
    [InlineData("116.00", "-116.00")]
    public void RejectsUnsupportedOrInconsistentData(string supported, string altered) =>
        Assert.Throws<FormatException>(() => Parse(Sample.Replace(supported, altered, StringComparison.Ordinal)));

    [Fact]
    public void RejectsADeclaredDocumentType() =>
        Assert.Throws<XmlException>(() => Parse("<!DOCTYPE f:Comprobante>" + Sample));

    private static CfdiInvoice Parse(string xml)
    {
        using var stream = new MemoryStream(Encoding.UTF8.GetBytes(xml));
        return CfdiInvoice.Parse(stream);
    }
}
