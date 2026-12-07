param([Parameter(Mandatory)][string]$Source, [switch]$UploadToLive)
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$root = (Resolve-Path -LiteralPath $Source).Path
$manifest = Get-Content -Raw -LiteralPath (Join-Path $root 'manifest.json') | ConvertFrom-Json
if ($manifest.count -ne 213 -or $manifest.templates.Count -ne 213) { throw 'Expected exactly 213 templates' }
$files = [System.Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
$null = $files.Add('manifest.json')
$recorded = @{}
foreach ($line in (Get-Content -LiteralPath (Join-Path $root 'checksums.sha256'))) {
  if ($line -notmatch '^([0-9a-fA-F]{64})\s+\*?(.+)$') { throw 'Invalid checksums.sha256 format' }
  $recorded[$Matches[2].Replace('\','/')] = $Matches[1].ToLowerInvariant()
}
$drift = [System.Collections.Generic.List[string]]::new()
foreach ($item in $manifest.templates) {
  foreach ($name in @($item.zip, $item.cover)) {
    if ($name -notmatch '^[^/\\:]+/[^/\\:]+/[^/\\:]+\.(?:zip|webp)$' -or $name -match '(^|/)\.{1,2}(/|$)' -or !$files.Add($name)) { throw "Invalid or duplicate asset path: $name" }
    $file = Get-Item -LiteralPath (Join-Path $root $name)
    if ($file.PSIsContainer -or ($file.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw "Invalid source file: $name" }
    $sha = (Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($recorded[$name] -ne $sha -or ($name -ceq $item.zip -and $file.Length -ne $item.bytes)) { $drift.Add($name) }
  }
}
# Preserve the original manifest and checksum sheet unchanged in the private backup.
# Drift blocks publication, not archival of the exact source bytes currently on disk.
if ($drift.Count) { Write-Warning ("Source manifest/checksum drift; private archival only: " + ($drift -join '; ')) }
$null = $files.Add('上传指南.md')
$null = $files.Add('checksums.sha256')
$work = Join-Path ([IO.Path]::GetTempPath()) ('no996-motion-market-' + [guid]::NewGuid().ToString('N'))
$null = New-Item -ItemType Directory -Path $work
$list = Join-Path $work 'files.txt'
[IO.File]::WriteAllText($list, (($files | Sort-Object) -join "`n") + "`n", [Text.UTF8Encoding]::new($false))
$archive = Join-Path $work 'no996-motion-market.tar'
& tar.exe -cf $archive -C $root -T $list
$items = @(& tar.exe -tf $archive)
if ($items.Count -ne 429) { throw "Unexpected tar file count: $($items.Count)" }
$archiveSha = (Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash.ToLowerInvariant()
Write-Output "Local archive: $archive ($((Get-Item -LiteralPath $archive).Length) bytes) sha256=$archiveSha"
if (!$UploadToLive) { return }
$sshOptions = @('-o','BatchMode=yes','-o','StrictHostKeyChecking=yes','-o','ConnectTimeout=12')
$remote = '/opt/no996-backend/market-private-archive/motion-213-' + $archiveSha.Substring(0,16)
& ssh @sshOptions no996-live "umask 077; install -d -m 0700 /opt/no996-backend/market-private-archive && mkdir -m 0700 '$remote'"
& scp @sshOptions $archive "no996-live:$remote/no996-motion-market.tar.partial"
& ssh @sshOptions no996-live "set -eu; cd '$remote'; echo '$archiveSha  no996-motion-market.tar.partial' | sha256sum -c -; chmod 600 no996-motion-market.tar.partial; mv -n no996-motion-market.tar.partial no996-motion-market.tar; test -f no996-motion-market.tar; printf 'Private archive verified: %s/no996-motion-market.tar\n' '$remote'"
