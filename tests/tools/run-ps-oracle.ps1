# Runs the REAL PowerShell modules of NEXORA (read-only, from the source repository) over tests/fixtures/diff-inputs.json
# and writes the results to tests/fixtures/diff-expected.json. The JS test (tests/differential.test.js) must give identical results.
#
#   powershell -NoProfile -File tests\tools\run-ps-oracle.ps1 -Source <powershell-nexora-checkout>
#
# Needs Windows PowerShell 5.1 (the version the original application runs on). Nothing is written outside tests/fixtures.
param([Parameter(Mandatory)][string]$Source)
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$fixtures = Join-Path (Split-Path -Parent $here) 'fixtures'
$script:TestMode = $true
foreach ($m in 'Utils', 'Strings', 'Priority', 'Config', 'Tasks') { . (Join-Path $Source "src\Modules\$m.ps1") }

$inputs = [IO.File]::ReadAllText((Join-Path $fixtures 'diff-inputs.json'), [Text.Encoding]::UTF8) | ConvertFrom-Json
$fixedNow = [datetime]::Parse($inputs.today, [Globalization.CultureInfo]::InvariantCulture)

# Get-Date without arguments returns the fixed "now" so that results are reproducible
function global:Get-Date {
    if ($args.Count -eq 0 -and $PSBoundParameters.Count -eq 0) { return $script:FixedNow }
    Microsoft.PowerShell.Utility\Get-Date @args
}
$script:FixedNow = $fixedNow

function Use-Language { param([string]$Lang) Set-Language $Lang; [Threading.Thread]::CurrentThread.CurrentCulture = $script:UiCulture }
function Try-Do { param([scriptblock]$Body) try { & $Body } catch { [pscustomobject]@{ error = $true } } }
function Plain { param($x) $x }   # placeholder so every case goes through one place

$out = [ordered]@{}

# ---- score (also exercises Test-TaskUrgent / Test-TaskOverdue)
$out.score = @(foreach ($c in $inputs.score) {
    Try-Do {
        Use-Language 'en'
        $s = Repair-Settings $c.settings
        $b = Get-ScoreBreakdown $c.task $s $fixedNow
        [pscustomobject]@{
            StatusValue = $b.StatusValue; Priority = $b.Priority; Deadline = $b.Deadline; Reminders = $b.Reminders; Age = $b.Age; Total = $b.Total
            Closed = [bool](Test-StatusClosed $c.task.statusId $s.statuses)
            Urgent = [bool](Test-TaskUrgent ([pscustomobject]@{ score = $b.Total; statusId = $c.task.statusId }) $s)
            Overdue = [bool](Test-TaskOverdue $c.task $s $fixedNow)
        }
    }
})

# ---- settings repair
$out.settings = @(foreach ($c in $inputs.settings) { Try-Do { Use-Language 'en'; Repair-Settings $c.raw } })

# ---- weights
$out.weights = @(foreach ($w in $inputs.weights) { Try-Do { , @(Get-NormalizedWeights ([double[]]@($w | ForEach-Object { if ($null -eq $_) { 0.0 } else { [double]$_ } }))) } })

# ---- tasks repair
$out.tasks = @(foreach ($c in $inputs.tasks) {
    Try-Do {
        Use-Language 'en'
        $s = Repair-Settings $c.settings
        $list = Repair-Tasks $c.raw $s
        [pscustomobject]@{ tasks = @($list); nextCodeNumber = $s.nextCodeNumber }
    }
})

# ---- history repair
$out.history = @(foreach ($raw in $inputs.history) { Try-Do { Use-Language 'en'; , @(Repair-History $raw) } })

# ---- to-do lists
$out.todos = @(foreach ($raw in $inputs.todos) {
    Try-Do { Use-Language 'en'; $l = ConvertTo-TodoList $raw; [pscustomobject]@{ list = $l; sig = (Get-TodoSignature $l); counts = (Get-TodoCounts ([pscustomobject]@{ todos = $l })) } }
})

# ---- Today state
$out.todayState = @(foreach ($raw in $inputs.todayState) { Try-Do { Use-Language 'en'; ConvertTo-TodayState $raw } })

# ---- dates, in both languages
$out.format = [ordered]@{}
$out.parse = [ordered]@{}
foreach ($lang in 'en', 'it') {
    Use-Language $lang
    $out.format[$lang] = @(foreach ($f in $inputs.dateFormats) {
        , @(foreach ($d in $inputs.formatDates) { Format-AppDate $d ([pscustomobject]@{ dateFormat = $f }) })
    })
    $out.parse[$lang] = @(foreach ($p in $inputs.parse) {
        $fmt = $p[1]
        $settings = if ($null -eq $fmt) { $null } else { [pscustomobject]@{ dateFormat = $fmt } }
        $r = ConvertFrom-AppDate $p[0] $settings
        if ($null -eq $r) { $null } else { $r.ToString('yyyy-MM-ddTHH:mm:ss', [Globalization.CultureInfo]::InvariantCulture) }
    })
}
$out.hints = [ordered]@{}
foreach ($lang in 'en', 'it') {
    Use-Language $lang
    $out.hints[$lang] = @(foreach ($h in $inputs.hints) { Format-DueHint $h $fixedNow })
}

# ---- links
$out.links = @(foreach ($l in $inputs.links) { [bool](Test-TaskLink ([string]$l)) })

# ---- name lists: Get-Referents / Get-Projects / Get-Clients sort with the current culture of the session
$out.lists = @(foreach ($c in $inputs.lists) {
    Use-Language $c.lang
    $mk = { param($names) $l = New-Object 'System.Collections.Generic.List[psobject]'; $i = 0; foreach ($n in $names) { $i++; $l.Add([pscustomobject]@{ id = "x$i"; name = $n }) }; $l }
    $tasks = @(foreach ($n in $c.taskNames) { [pscustomobject]@{ referent = $n; project = $n; client = $n } })
    $script:State = [pscustomobject]@{
        Settings = [pscustomobject]@{ referents = (& $mk $c.settingsNames); projects = (& $mk $c.settingsNames); clients = (& $mk $c.settingsNames) }
        Tasks = $tasks
    }
    [pscustomobject]@{ referents = @(Get-Referents); projects = @(Get-Projects); clients = @(Get-Clients) }
})

# ---- next task code
$out.codes = @(foreach ($c in $inputs.codes) {
    Use-Language 'en'
    $script:State = [pscustomobject]@{
        Settings = [pscustomobject]@{ codePrefix = $c.prefix; nextCodeNumber = $c.next }
        Tasks = @(foreach ($k in $c.codes) { [pscustomobject]@{ code = $k } })
    }
    Try-Do { Get-NextTaskCode }
})

# ---- task input validation (messages in both languages)
$out.validate = [ordered]@{}
foreach ($lang in 'en', 'it') {
    $out.validate[$lang] = @(foreach ($c in $inputs.validate) {
        Use-Language $lang
        $s = Get-DefaultSettings
        $script:State = [pscustomobject]@{
            Settings = $s
            Tasks = @([pscustomobject]@{ id = 'id-1'; code = 'TSK-1' }, [pscustomobject]@{ id = 'id-2'; code = 'tsk-2' })
        }
        $in = @{}
        foreach ($p in $c.input.PSObject.Properties) { $in[$p.Name] = $p.Value }
        , @(Test-TaskInput $in $c.except)
    })
}

$json = $out | ConvertTo-Json -Depth 12 -Compress
[IO.File]::WriteAllText((Join-Path $fixtures 'diff-expected.json'), $json, (New-Object Text.UTF8Encoding($false)))
Write-Host ('PowerShell {0}: results written ({1} KB)' -f $PSVersionTable.PSVersion, [math]::Round($json.Length / 1KB))
