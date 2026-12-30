param([string]$Skills = "$PSScriptRoot\skills")
$ErrorActionPreference = 'Stop'
$cli = Join-Path $Skills 'memo-recall\cli.cjs'
$parent = [IO.Path]::GetFullPath([IO.Path]::GetTempPath())
$tempStore = Join-Path $parent ([guid]::NewGuid().ToString('N'))
$owned = $false
$before = @{}
$names = @('LOCALAPPDATA','HOME','USERPROFILE','APPDATA','TEMP','TMP','XDG_CONFIG_HOME','XDG_DATA_HOME','XDG_CACHE_HOME','XDG_STATE_HOME')
foreach ($key in $names) { $before[$key] = [Environment]::GetEnvironmentVariable($key,'Process') }
$encoding = [Console]::OutputEncoding
try {
  $dir = New-Item -ItemType Directory -Path $tempStore -ErrorAction Stop
  if (($dir.Attributes -band [IO.FileAttributes]::ReparsePoint) -or ($dir.Parent.FullName -ne $parent.TrimEnd('\'))) { throw 'Unsafe test directory' }
  $owned = $true
  foreach ($key in $names) { [Environment]::SetEnvironmentVariable($key,$tempStore,'Process') }
  & node -e "const fs=require('fs');if(fs.realpathSync(process.env.LOCALAPPDATA)!==fs.realpathSync(process.argv[1]) || require('os').homedir()!==process.argv[1])process.exit(1)" $tempStore
  if ($LASTEXITCODE -ne 0) { throw 'Unsafe test profile' }
  & node (Join-Path $Skills 'memo-recall\access.cjs') set --manual | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'Test policy failed' }
  [Console]::OutputEncoding = $OutputEncoding = [Text.UTF8Encoding]::new($false)
  function Invoke-Note($request) {
    $r = $request | node $cli
    if ($LASTEXITCODE -ne 0) { throw 'CLI failed' }
    $r | ConvertFrom-Json
  }
  $text = 'D\u00f9ng SQLite cho d\u1ef1 \u00e1n. $HOME `demo`'
  $text = [regex]::Unescape($text)
  $result = Invoke-Note (@{op='save';id='sqlite';kind='decision';text=$text} | ConvertTo-Json -Compress)
  $found = Invoke-Note '{"op":"find","q":"du an"}'
  if ($found.notes[0].text -cne $text) { throw 'UTF-8 roundtrip failed' }
  $null = Invoke-Note (@{op='archive';id='sqlite';rev=$result.rev} | ConvertTo-Json -Compress)
  if ((Invoke-Note '{"op":"list","archived":true}').total -ne 1) { throw 'Archive failed' }
  $null = Invoke-Note (@{op='restore';id='sqlite';rev=$result.rev} | ConvertTo-Json -Compress)
  $null = Invoke-Note '{"op":"save","kind":"checkpoint","id":"checkpoint","text":"test"}'
  if ((Invoke-Note '{"op":"find"}').notes[0].id -ne 'checkpoint') { throw 'Checkpoint failed' }
  'PASS: standalone Node CLI via PowerShell, UTF-8, save, find, archive, list, restore and checkpoint.'
} finally {
  foreach ($key in $names) { [Environment]::SetEnvironmentVariable($key,$before[$key],'Process') }
  [Console]::OutputEncoding = $encoding
  if ($owned -and -not ((Get-Item -LiteralPath $tempStore).Attributes -band [IO.FileAttributes]::ReparsePoint)) {
    Remove-Item -LiteralPath $tempStore -Recurse -Force
  }
}
