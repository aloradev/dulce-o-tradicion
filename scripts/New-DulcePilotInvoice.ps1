#Requires -Version 7.2
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$id = [Guid]::NewGuid().ToString('D')
$localTime = [TimeZoneInfo]::ConvertTimeBySystemTimeZoneId([DateTimeOffset]::UtcNow, 'America/Cancun')
$issuedAt = $localTime.ToString("yyyy-MM-dd'T'HH:mm:ss", [Globalization.CultureInfo]::InvariantCulture)
$path = Join-Path ([IO.Path]::GetTempPath()) "dulce-pilot-$id.xml"

@"
<?xml version="1.0" encoding="utf-8"?>
<!-- Synthetic pilot fixture for the local import parser. -->
<c:Comprobante xmlns:c="http://www.sat.gob.mx/cfd/4" xmlns:t="http://www.sat.gob.mx/TimbreFiscalDigital" Version="4.0" TipoDeComprobante="I" Moneda="MXN" Fecha="$issuedAt" Serie="PILOTO" Folio="001" Sello="AAAA" SubTotal="450.00" Total="522.00">
  <c:Emisor Rfc="AAA010101AAA"/>
  <c:Receptor Rfc="XAXX010101000"/>
  <c:Complemento>
    <t:TimbreFiscalDigital Version="1.1" UUID="$id" FechaTimbrado="$issuedAt" SelloCFD="AAAA" SelloSAT="BBBB"/>
  </c:Complemento>
</c:Comprobante>
"@ | Set-Content -LiteralPath $path -Encoding utf8NoBOM

[pscustomobject]@{ Path = $path; FiscalId = $id }
