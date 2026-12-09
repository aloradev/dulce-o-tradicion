using System.Globalization;
using System.Text.RegularExpressions;
using System.Xml;
using System.Xml.Linq;

namespace DulceTradicion.Application;

public sealed record CfdiInvoice(Guid FiscalId, string IssuerTaxId, string ReceiverTaxId, DateTime IssuedAt,
    string? Series, string? Folio, decimal Subtotal, decimal Total)
{
    public const int MaxXmlBytes = 1_048_576;
    private static readonly XNamespace Cfdi = "http://www.sat.gob.mx/cfd/4";
    private static readonly XNamespace Stamp = "http://www.sat.gob.mx/TimbreFiscalDigital";

    public static CfdiInvoice Parse(Stream source)
    {
        using var reader = XmlReader.Create(source, new XmlReaderSettings
        {
            DtdProcessing = DtdProcessing.Prohibit,
            XmlResolver = null,
            MaxCharactersInDocument = MaxXmlBytes
        });
        var root = XDocument.Load(reader).Root;
        if (root?.Name.LocalName != "Comprobante")
            throw new FormatException("El XML no contiene un comprobante CFDI. Exporta el XML de la factura desde CONTPAQi.");
        if (root.Name.Namespace != Cfdi || Attribute(root, "Version") != "4.0")
            throw new FormatException("El XML debe estar en formato CFDI 4.0. Verifica la versión del comprobante en CONTPAQi.");
        if (Attribute(root, "TipoDeComprobante") != "I")
            throw new FormatException("Para vincular una factura, elige el XML de ingreso (tipo I). Los complementos de pago y las notas de crédito son comprobantes distintos.");
        if (Attribute(root, "Moneda") != "MXN")
            throw new FormatException("Solo se pueden vincular facturas en pesos mexicanos (MXN). Verifica la moneda en el comprobante de CONTPAQi.");

        var stamp = Only(root.Elements(Cfdi + "Complemento").Elements(Stamp + "TimbreFiscalDigital"));
        var issuer = Only(root.Elements(Cfdi + "Emisor"));
        var receiver = Only(root.Elements(Cfdi + "Receptor"));
        if (stamp is null || Attribute(stamp, "Version") != "1.1" ||
            !Guid.TryParseExact(Attribute(stamp, "UUID"), "D", out var fiscalId) || fiscalId == Guid.Empty ||
            !TryDate(Attribute(stamp, "FechaTimbrado"), out _) ||
            string.IsNullOrWhiteSpace(Attribute(stamp, "SelloSAT")) ||
            string.IsNullOrWhiteSpace(Attribute(root, "Sello")) ||
            Attribute(stamp, "SelloCFD") != Attribute(root, "Sello"))
            throw new FormatException("Falta un timbre fiscal 1.1 con UUID, fecha y sellos coherentes.");

        var issuerTaxId = Attribute(issuer, "Rfc");
        var receiverTaxId = Attribute(receiver, "Rfc");
        var series = Attribute(root, "Serie");
        var folio = Attribute(root, "Folio");
        if (issuerTaxId is not { Length: 12 or 13 } || receiverTaxId is not { Length: 12 or 13 } ||
            !ValidTaxId(issuerTaxId) || !ValidTaxId(receiverTaxId) ||
            series?.Length > 25 || folio?.Length > 40 ||
            !TryDate(Attribute(root, "Fecha"), out var issuedAt) ||
            !TryAmount(Attribute(root, "SubTotal"), out var subtotal) || !TryAmount(Attribute(root, "Total"), out var total))
            throw new FormatException("Revisa los RFC, la fecha, el folio y los importes del comprobante.");

        return new(fiscalId, issuerTaxId, receiverTaxId, issuedAt, series, folio, subtotal, total);
    }

    private static XElement? Only(IEnumerable<XElement> elements)
    {
        var matches = elements.Take(2).ToArray();
        return matches.Length == 1 ? matches[0] : null;
    }

    private static string? Attribute(XElement? element, string name) => (string?)element?.Attribute(name);

    private static bool ValidTaxId(string value) => Regex.IsMatch(value, @"\A[A-ZÑ&]{3,4}[0-9]{6}[A-Z0-9]{3}\z");

    private static bool TryDate(string? value, out DateTime result) =>
        DateTime.TryParseExact(value, "yyyy-MM-dd'T'HH:mm:ss", CultureInfo.InvariantCulture, DateTimeStyles.None, out result);

    private static bool TryAmount(string? value, out decimal result)
    {
        result = 0;
        if (string.IsNullOrEmpty(value) || value.Length > 25) return false;
        var separator = value.IndexOf('.');
        return (separator < 0 || value.Length - separator - 1 <= 6) &&
            decimal.TryParse(value, NumberStyles.AllowDecimalPoint, CultureInfo.InvariantCulture, out result) &&
            result < 1_000_000_000_000_000_000m;
    }
}
