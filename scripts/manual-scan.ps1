# Manual test for the scan engine. Needs the server running (npm run dev).
# Registers a throwaway user, creates a project, uploads the lockfile fixture,
# scans it against the live OSV.dev and npm APIs, and prints the summary and findings.
# Nothing secret is stored: the user, password and project are created per run.

param(
    [string]$BaseUrl = 'http://localhost:5000'
)

$ErrorActionPreference = 'Stop'

$repoRoot = Split-Path -Parent $PSScriptRoot
$fixture = Join-Path $repoRoot 'server\tests\fixtures\lockfile-v3-basic.json'
if (-not (Test-Path $fixture)) {
    throw "Fixture not found: $fixture"
}

$suffix = [guid]::NewGuid().ToString('N').Substring(0, 8)
$email = "manual-$suffix@example.test"
$password = [guid]::NewGuid().ToString('N') + 'Aa1'

Write-Host "1. Registering a throwaway user ($email)"
$registerBody = @{ name = 'Manual Tester'; email = $email; password = $password } | ConvertTo-Json
$register = Invoke-RestMethod -Method Post -Uri "$BaseUrl/api/auth/register" `
    -ContentType 'application/json' -Body $registerBody
$auth = @{ Authorization = "Bearer $($register.token)" }

Write-Host '2. Creating a project'
$projectBody = @{ name = "Scan test $suffix" } | ConvertTo-Json
$project = Invoke-RestMethod -Method Post -Uri "$BaseUrl/api/projects" -Headers $auth `
    -ContentType 'application/json' -Body $projectBody
$projectId = $project.project.id

Write-Host '3. Uploading server/tests/fixtures/lockfile-v3-basic.json'
$uploadJson = curl.exe -s -X POST "$BaseUrl/api/projects/$projectId/uploads" `
    -H "Authorization: Bearer $($register.token)" `
    -F "packageLock=@$fixture"
$upload = $uploadJson | ConvertFrom-Json
if (-not $upload.upload) {
    throw "Upload failed: $uploadJson"
}
$uploadId = $upload.upload.id
Write-Host "   upload $uploadId, $($upload.upload.counts.total) dependencies"

Write-Host '4. Starting a scan (this calls OSV.dev and the npm registry; it can take a while)'
$scan = Invoke-RestMethod -Method Post `
    -Uri "$BaseUrl/api/projects/$projectId/uploads/$uploadId/scans" -Headers $auth
$scanId = $scan.scan.id

Write-Host ''
Write-Host '=== Scan summary ==='
[pscustomobject]@{
    status          = $scan.scan.status
    riskScore       = $scan.scan.riskScore
    packages        = $scan.scan.counts.packages
    vulnerabilities = $scan.scan.counts.vulnerabilities
    signals         = $scan.scan.counts.signals
    critical        = $scan.scan.counts.bySeverity.critical
    high            = $scan.scan.counts.bySeverity.high
    medium          = $scan.scan.counts.bySeverity.medium
    low             = $scan.scan.counts.bySeverity.low
} | Format-List

Write-Host '=== Coverage (what was and was not checked) ==='
foreach ($item in $scan.scan.coverage) {
    Write-Host "$($item.check): $($item.status)"
    foreach ($gap in $item.notChecked) {
        Write-Host "   not checked: $($gap.name)@$($gap.version) - $($gap.reason)"
    }
}

Write-Host ''
Write-Host '=== Findings (highest risk first) ==='
$findings = Invoke-RestMethod -Method Get `
    -Uri "$BaseUrl/api/projects/$projectId/scans/$scanId/findings?limit=100" -Headers $auth
$findings.items |
    Select-Object @{ n = 'score'; e = { $_.score } },
                  @{ n = 'kind'; e = { $_.kind } },
                  @{ n = 'package'; e = { $_.packageName } },
                  @{ n = 'versions'; e = { $_.versions -join ', ' } },
                  @{ n = 'severity'; e = { $_.severity } },
                  @{ n = 'advisoryOrSignal'; e = { if ($_.osvId) { $_.osvId } else { $_.signalKind } } },
                  @{ n = 'fixedVersions'; e = { $_.fixedVersions -join ', ' } } |
    Format-Table -AutoSize

Write-Host "Total findings: $($findings.total)"
Write-Host "Full scan: $BaseUrl/api/projects/$projectId/scans/$scanId"

Write-Host ''
Write-Host '5. Marking the first vulnerability ignored, then rescanning'
$vuln = $findings.items | Where-Object { $_.kind -eq 'vulnerability' } | Select-Object -First 1
if (-not $vuln) {
    Write-Host '   No vulnerability found; skipping triage, compare and fix advice.'
    return
}
$ignoreBody = @{ status = 'ignored'; reason = 'Manual test: accepted for this run' } | ConvertTo-Json
$ignored = Invoke-RestMethod -Method Patch `
    -Uri "$BaseUrl/api/projects/$projectId/scans/$scanId/findings/$($vuln.id)" `
    -Headers $auth -ContentType 'application/json' -Body $ignoreBody
Write-Host "   $($vuln.packageName) $($vuln.osvId) is now $($ignored.finding.status)"

$rescan = Invoke-RestMethod -Method Post `
    -Uri "$BaseUrl/api/projects/$projectId/uploads/$uploadId/scans" -Headers $auth
$rescanId = $rescan.scan.id
Write-Host "   rescan ${rescanId}: $($rescan.scan.status), risk $($rescan.scan.riskScore)"

$ignoredAfter = Invoke-RestMethod -Method Get `
    -Uri "$BaseUrl/api/projects/$projectId/scans/$rescanId/findings?status=ignored" -Headers $auth
Write-Host "   ignored findings in the rescan: $($ignoredAfter.total)"

Write-Host ''
Write-Host '=== Compare (first scan -> rescan) ==='
$compare = Invoke-RestMethod -Method Get `
    -Uri "$BaseUrl/api/projects/$projectId/compare?base=$scanId&head=$rescanId" -Headers $auth
foreach ($name in 'new', 'resolved', 'notChecked', 'severityChanged', 'unchanged') {
    Write-Host ("{0,-16} {1}" -f $name, $compare.categories.$name.count)
}

Write-Host ''
Write-Host '=== Fix advice (first scan) ==='
$advice = Invoke-RestMethod -Method Get `
    -Uri "$BaseUrl/api/projects/$projectId/scans/$scanId/fix-advice" -Headers $auth
$advice.items |
    Select-Object packageName, action, suggestedVersion, majorChange, command, reason |
    Format-Table -AutoSize
Write-Host $advice.disclaimer
