# Requires the disposable PostgreSQL service after check-session.sh.
$ErrorActionPreference = 'Stop'
$root = Join-Path $PSScriptRoot '..'
$backup = & (Join-Path $root 'scripts/Backup-DulceDatabase.ps1') -SourceService dulce_ci `
    -Destination (Join-Path $env:DULCE_RECOVERY_WORK 'backups')

$tampered = Join-Path $env:DULCE_RECOVERY_WORK 'tampered.dump'
Set-Content -LiteralPath $tampered -Value 'invalid backup'
Copy-Item -LiteralPath $backup.Checksum -Destination "$tampered.sha256"
try {
    & (Join-Path $root 'scripts/Test-DulceDatabaseRestore.ps1') -Archive $tampered -Username postgres
    throw 'The restore accepted a modified archive.'
} catch {
    if ($_.Exception.Message -notlike '*checksum SHA-256*') { throw }
}

$restored = & (Join-Path $root 'scripts/Test-DulceDatabaseRestore.ps1') -Archive $backup.Archive -Username postgres
if ($restored.Counts.migrations -lt 1 -or $restored.Counts.orders -ne 2 -or
    $restored.Counts.invoices -ne 2 -or $restored.Counts.payments -ne 2) {
    throw 'The recovery drill did not recover the expected test records.'
}
Write-Output "Verified recovery into $($restored.Database)."
