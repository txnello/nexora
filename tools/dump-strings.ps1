# Dumps the Italian translation table of the PowerShell version (Strings.ps1) to JSON (UTF-8, no BOM).
# The table is case-sensitive ('Today' and 'today' are different keys), so the JSON is built by hand: [ordered]@{} would merge them.
param([Parameter(Mandatory)][string]$Source, [Parameter(Mandatory)][string]$Out)
$ErrorActionPreference = 'Stop'
. (Join-Path $Source 'src\Modules\Utils.ps1')
. (Join-Path $Source 'src\Modules\Strings.ps1')
$keys = [string[]]@($script:It.Keys)
[Array]::Sort($keys, [StringComparer]::Ordinal)
$parts = foreach ($k in $keys) { (ConvertTo-Json -InputObject $k -Compress) + ':' + (ConvertTo-Json -InputObject ([string]$script:It[$k]) -Compress) }
[IO.File]::WriteAllText($Out, '{' + ($parts -join ',') + '}', (New-Object Text.UTF8Encoding($false)))
Write-Host "Keys: $($keys.Count)"
