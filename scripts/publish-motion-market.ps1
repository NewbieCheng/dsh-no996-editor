param(
  [Parameter(Mandatory)][string]$Candidates,
  [Parameter(Mandatory)][string]$PackagesDir,
  [string]$ApiBase = 'https://worker.bujiaban.top',
  [string]$Category = 'No996 模板市场',
  [int]$MinPluginVersion = 0,
  [string]$RightsFile = '',
  [switch]$Publish,
  [switch]$DryRun
)
$ErrorActionPreference = 'Stop'
$data = Get-Content -Raw -LiteralPath $Candidates | ConvertFrom-Json
$rows = @($data.rows | Where-Object { $_.sha256 })
if ($rows.Count -ne 213) { throw "Expected 213 importable packages, found $($rows.Count)" }
# Authorization is per entry and must carry a reference and a date, so a public
# listing can always be traced back to the statement that allowed it.
if ($RightsFile) {
  $rights = @{}
  foreach ($line in (Import-Csv -LiteralPath $RightsFile)) {
    if (!$line.id) { continue }
    $rights[$line.id] = $line
  }
  foreach ($row in $rows) {
    $entry = $rights[$row.id]
    if (!$entry) { continue }
    if ($entry.authorization_ref -and $entry.authorized_on) {
      $row.redistribution = $entry.redistribution
    }
  }
}
# Refuse to publish while the source packages declare redistribution blocked/forbidden.
$blocked = @($rows | Where-Object { $_.redistribution -ne 'cleared_for_redistribution' })
if ($Publish -and $blocked.Count) {
  throw "Refusing -Publish: $($blocked.Count)/$($rows.Count) packages still declare redistribution '$($blocked[0].redistribution)'. Record an authorization statement per row (redistribution=cleared_for_redistribution) first."
}
$token = $env:NO996_ADMIN_TOKEN
if (!$DryRun -and !$token) { throw 'NO996_ADMIN_TOKEN is required (admin JWT with api.market.write).' }
$headers = @{ Authorization = "Bearer $token" }
$plan = foreach ($row in $rows) {
  $file = Join-Path $PackagesDir $row.file
  $actual = (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant()
  if ($actual -ne $row.sha256) { throw "Local package hash mismatch for $($row.file)" }
  [pscustomobject]@{ row = $row; file = $file; published = [bool]$Publish }
}
Write-Output ("plan: {0} packages, total {1:N0} bytes, publish={2}, dryRun={3}" -f $plan.Count, ($rows | Measure-Object bytes -Sum).Sum, [bool]$Publish, [bool]$DryRun)
if ($DryRun) { $plan | Select-Object -First 3 | ForEach-Object { Write-Output ("would upload {0} -> {1}" -f $_.row.id, $_.row.title) }; return }

# Upload is idempotent by content hash: the backend stores one file per SHA and
# derives a suggested slug, so re-running after a failure does not duplicate.
$index = 0
foreach ($entry in $plan) {
  $index++
  $row = $entry.row
  $form = @{ file = Get-Item -LiteralPath $entry.file }
  $uploaded = Invoke-RestMethod -Method Post -Uri "$ApiBase/api/v1/admin/video-templates/upload-package" -Headers $headers -Form $form
  $body = @{
    slug = $row.id; title = $row.title; summary = ''; description = ''
    category = $Category; tags = @($row.category, $row.ratio)
    format = 'motion'; aspect_ratio = $row.importRatio
    width = 0; height = 0; duration_sec = [double]$row.seconds; scene_count = [int]$row.importScenes
    cover_url = ''; preview_video_url = ''
    package_file = $uploaded.package_file; package_original_name = $uploaded.package_original_name
    package_sha256 = $uploaded.package_sha256; package_size_bytes = $uploaded.package_size_bytes
    min_plugin_version = ''; featured = $false; published = $entry.published; sort_order = $index
    price_points = 0; free_until = $null
  } | ConvertTo-Json -Depth 5
  try {
    Invoke-RestMethod -Method Post -Uri "$ApiBase/api/v1/admin/video-templates" -Headers $headers -ContentType 'application/json' -Body $body | Out-Null
  } catch {
    # A re-run hits the existing slug: update it instead of creating a duplicate.
    Invoke-RestMethod -Method Put -Uri "$ApiBase/api/v1/admin/video-templates/$($row.id)" -Headers $headers -ContentType 'application/json' -Body $body | Out-Null
  }
  Write-Output ("[{0}/{1}] {2}" -f $index, $plan.Count, $row.id)
}
Write-Output 'done'
