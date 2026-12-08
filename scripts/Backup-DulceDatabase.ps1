#Requires -Version 7.2
[CmdletBinding()]
param(
    [Parameter(Mandatory)]
    [ValidatePattern('\A[A-Za-z0-9_-]+\z')]
    [string] $SourceService,

    [Parameter(Mandatory)]
    [string] $Destination
)

$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $false

$directory = Get-Item -LiteralPath $Destination
if ($directory -isnot [IO.DirectoryInfo]) { throw 'El destino debe ser un directorio existente.' }
$repository = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$relative = [IO.Path]::GetRelativePath($repository, $directory.FullName)
if (![IO.Path]::IsPathRooted($relative) -and $relative -ne '..' -and
    !$relative.StartsWith('..' + [IO.Path]::DirectorySeparatorChar)) {
    throw 'Elige un directorio privado fuera del repositorio.'
}
$dump = (Get-Command pg_dump -CommandType Application | Select-Object -First 1).Source
$restore = (Get-Command pg_restore -CommandType Application | Select-Object -First 1).Source

$stamp = [DateTimeOffset]::UtcNow.ToString('yyyyMMddTHHmmssZ', [Globalization.CultureInfo]::InvariantCulture)
$suffix = [Guid]::NewGuid().ToString('N').Substring(0, 8)
$archive = Join-Path $directory.FullName "dulce-$stamp-$suffix.dump"
$draft = "$archive.partial"
try {
    & $dump --no-password --format=custom --file=$draft --dbname="service=$SourceService"
    if ($LASTEXITCODE -ne 0) { throw 'pg_dump no pudo completar el respaldo.' }

    $contents = & $restore --list $draft
    if ($LASTEXITCODE -ne 0 -or !($contents -match '\bTABLE DATA dulce sales_orders\b')) {
        throw 'El archivo no contiene una copia legible del esquema de Dulce o Tradición.'
    }

    $hash = (Get-FileHash -LiteralPath $draft -Algorithm SHA256).Hash
    Move-Item -LiteralPath $draft -Destination $archive
    Set-Content -LiteralPath "$archive.sha256" -Value $hash -Encoding ascii
    [pscustomobject]@{ Archive = $archive; Checksum = "$archive.sha256"; Sha256 = $hash }
} finally {
    if (Test-Path -LiteralPath $draft -PathType Leaf) { Remove-Item -LiteralPath $draft }
}
