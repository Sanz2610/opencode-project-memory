param([string]$Skills = "$PSScriptRoot\skills")
$ErrorActionPreference = 'Stop'
$cli = Join-Path $Skills 'memo-recall\cli.cjs'
$tempStore = Join-Path ([IO.Path]::GetTempPath()) ([guid]::NewGuid().ToString('N'))
$oldStore = $env:LOCALAPPDATA
$encoding = [Console]::OutputEncoding
try {
  New-Item -ItemType Directory -Path $tempStore | Out-Null
  $env:LOCALAPPDATA = $tempStore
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
  $env:LOCALAPPDATA = $oldStore
  [Console]::OutputEncoding = $encoding
  Remove-Item -LiteralPath $tempStore -Recurse -Force
}
