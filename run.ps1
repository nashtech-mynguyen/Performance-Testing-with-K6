param(
    [ValidateSet('1', '2', 'all')]
    [string]$Exam = 'all',
    [string]$BaseUrl = ''
)

$ErrorActionPreference = 'Stop'

if (-not (Get-Command k6 -ErrorAction SilentlyContinue)) {
    Write-Error "k6 is not installed or not in PATH. Install via: winget install --id GrafanaLabs.k6 -e"
    exit 1
}

$k6Version = (& k6 version 2>$null | Select-Object -First 1) -replace '^k6\s+', ''

$examConfigs = @{
    '1' = @{ Id = 'exam-1'; Script = 'tests/Examination_1.js' }
    '2' = @{ Id = 'exam-2'; Script = 'tests/Examination_2.js' }
}

$targets = if ($Exam -eq 'all') { @('1', '2') } else { @($Exam) }
$overallExitCode = 0

foreach ($key in $targets) {
    $cfg = $examConfigs[$key]
    $timestamp = Get-Date -Format 'yyyy-MM-dd_HH-mm-ss'
    $runDir = "reports/$($cfg.Id)/$timestamp"
    $latestDir = "reports/$($cfg.Id)/latest"

    New-Item -ItemType Directory -Path $runDir -Force | Out-Null
    New-Item -ItemType Directory -Path $latestDir -Force | Out-Null

    $k6Args = @('run', '-e', "REPORT_DIR=$runDir", '-e', "RUN_ID=$timestamp", '-e', "K6_VERSION=$k6Version")
    if (-not [string]::IsNullOrWhiteSpace($BaseUrl)) {
        $k6Args += @('-e', "BASE_URL=$BaseUrl")
    }
    $k6Args += $cfg.Script

    Write-Host "=== Running $($cfg.Id): $($cfg.Script) -> $runDir ===" -ForegroundColor Cyan

    $logPath = Join-Path $runDir 'console.log'
    $prevPref = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    & k6 @k6Args 2>&1 | ForEach-Object { "$_" } | Tee-Object -FilePath $logPath
    $exitCode = $LASTEXITCODE
    $ErrorActionPreference = $prevPref

    Get-ChildItem -Path $runDir -File | ForEach-Object {
        Copy-Item -Path $_.FullName -Destination (Join-Path $latestDir $_.Name) -Force
    }

    Write-Host "Saved reports to $runDir and synced to $latestDir (exit code: $exitCode)" -ForegroundColor Green

    if ($exitCode -ne 0) {
        $overallExitCode = $exitCode
    }
}

exit $overallExitCode