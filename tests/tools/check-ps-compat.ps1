# Checks that data files written by the Electron app (Node) are read correctly by the REAL PowerShell modules of NEXORA 1.0.8.
# Read-only on both sides: the data folder is only read, the PS sources are only dot-sourced.
#
#   powershell -NoProfile -File tests\tools\check-ps-compat.ps1 -Source <powershell-nexora-checkout> -DataDir <a TEMP data folder written by the selftest>
#
# Refuses to run on a folder outside the OS temp directory, so it can never be pointed at real user data by mistake.
param([Parameter(Mandatory)][string]$Source, [Parameter(Mandatory)][string]$DataDir)
$ErrorActionPreference = 'Stop'
$tmp = [IO.Path]::GetFullPath([IO.Path]::GetTempPath())
if (-not ([IO.Path]::GetFullPath($DataDir)).StartsWith($tmp, [StringComparison]::OrdinalIgnoreCase)) { throw 'DataDir must be inside the temp folder.' }
$script:TestMode = $true
foreach ($m in 'Utils', 'Strings', 'Priority', 'Config', 'Tasks') { . (Join-Path $Source "src\Modules\$m.ps1") }

function Read-Json { param($n) $raw = [IO.File]::ReadAllText((Join-Path $DataDir $n), [Text.Encoding]::UTF8); if ($raw.Length -gt 0 -and [int][char]$raw[0] -eq 0xFEFF) { $raw = $raw.Substring(1) }; ConvertFrom-Json -InputObject $raw }
$fail = 0
function Check { param([bool]$Cond, [string]$Name) if ($Cond) { Write-Host "  ok   $Name" } else { Write-Host "  FAIL $Name"; $script:fail++ } }

$rs = Read-Json 'settings.json'; $rt = Read-Json 'tasks.json'; $rh = Read-Json 'history.json'
$settings = Repair-Settings $rs
$rawTasks = @($rt.tasks)
$tasks = Repair-Tasks $rt.tasks $settings
$hist = Repair-History $rh.entries
Write-Host "settings: $($settings.statuses.Count) statuses, $($settings.priorities.Count) priorities; tasks: $($tasks.Count); history: $($hist.Count)"

Check ($tasks.Count -eq $rawTasks.Count) 'every task written by Node survives Repair-Tasks'
Check (@($settings.statuses | Where-Object { $_.PSObject.Properties.Name -contains 'scoreValue' }).Count -eq $settings.statuses.Count) 'statuses keep scoreValue'
$srcTodos = @($rawTasks | ForEach-Object { @($_.todos).Count } | Measure-Object -Sum).Sum
$psTodos = @($tasks | ForEach-Object { @($_.todos).Count } | Measure-Object -Sum).Sum
Check ($srcTodos -eq $psTodos) "to-dos kept ($srcTodos)"
Check ($null -ne $rt.PSObject.Properties['today']) "tasks.json has the 'today' block"
Check ($null -ne $rs.PSObject.Properties['preferencesVersion']) 'settings.json has preferencesVersion'
Check ($null -ne $rs.PSObject.Properties['lastRunVersion']) 'settings.json has lastRunVersion'
Check ($settings.clients.Count -ge 1 -and $settings.projects.Count -ge 1) 'clients and projects lists present'
$scores = @($tasks | Where-Object { -not (Test-StatusClosed (Get-StatusById $_.statusId)) } | Select-Object -First 5)
$ok = $true; foreach ($t in $scores) { try { [void](Get-TaskScore $t) } catch { $ok = $false } }
Check $ok 'Get-TaskScore works on Node-written tasks'
if ($fail -gt 0) { Write-Host "COMPAT FAILED ($fail)"; exit 1 } else { Write-Host 'COMPAT PASSED' }
