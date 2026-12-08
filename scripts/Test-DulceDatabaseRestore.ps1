#Requires -Version 7.2
[CmdletBinding()]
param(
    [Parameter(Mandatory)]
    [string] $Archive,

    [ValidateRange(1, 65535)]
    [int] $Port = 5432,

    [ValidatePattern('\A[A-Za-z_][A-Za-z0-9_]*\z')]
    [string] $Username = 'dulce'
)

$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $false

$file = Get-Item -LiteralPath $Archive
if ($file -isnot [IO.FileInfo]) { throw 'Selecciona un archivo de respaldo.' }
$expected = (Get-Content -LiteralPath "$($file.FullName).sha256" -Raw).Trim()
if ($expected -notmatch '\A[0-9A-Fa-f]{64}\z' -or
    (Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash -ine $expected) {
    throw 'El respaldo no coincide con su checksum SHA-256.'
}
$psql = (Get-Command psql -CommandType Application | Select-Object -First 1).Source
$restore = (Get-Command pg_restore -CommandType Application | Select-Object -First 1).Source
$contents = & $restore --list $file.FullName
if ($LASTEXITCODE -ne 0 -or !($contents -match '\bTABLE DATA dulce sales_orders\b')) {
    throw 'El archivo no contiene una copia legible del esquema de Dulce o Tradición.'
}

$suffix = [Guid]::NewGuid().ToString('N').Substring(0, 12)
$database = "dulce_restore_$suffix"
$localConnection = "host=127.0.0.1 hostaddr=127.0.0.1 port=$Port user=$Username sslmode=disable"
$maintenance = "$localConnection dbname=postgres"
$target = "$localConnection dbname=$database"
$psqlOptions = @('--no-psqlrc', '--no-password', '--set=ON_ERROR_STOP=1')

& $psql @psqlOptions --dbname=$maintenance --command="CREATE DATABASE $database TEMPLATE template0" | Out-Null
if ($LASTEXITCODE -ne 0) { throw "No se pudo crear la base local $database." }

& $restore --no-password --single-transaction --no-owner --no-privileges --dbname=$target $file.FullName
if ($LASTEXITCODE -ne 0) { throw "Falló la restauración en la base local $database." }

$query = @'
SELECT json_build_object(
    'migrations', (SELECT count(*) FROM public."__EFMigrationsHistory"),
    'customers', (SELECT count(*) FROM dulce.customers),
    'orders', (SELECT count(*) FROM dulce.sales_orders),
    'invoices', (SELECT count(*) FROM dulce.order_invoices),
    'payments', (SELECT count(*) FROM dulce.invoice_payments)
);
'@
$result = & $psql @psqlOptions --dbname=$target --tuples-only --no-align --command=$query
if ($LASTEXITCODE -ne 0) { throw "La base local $database no pasó la verificación de lectura." }
$counts = $result | ConvertFrom-Json
if ($counts.migrations -lt 1) { throw "La base local $database no tiene historial de migraciones." }

[pscustomobject]@{ Database = $database; Counts = $counts }
