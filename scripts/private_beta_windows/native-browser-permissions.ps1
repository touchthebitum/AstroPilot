$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot 'native-functions.ps1')
$expected='__SOURCE_SHA__'
$root=[IO.Path]::GetFullPath((Split-Path -Parent $PSScriptRoot)).TrimEnd('\')
if($env:OS -ne 'Windows_NT'){throw 'Windows requis.'}
if($root -notmatch '^[A-Za-z]:\\'){throw 'Un dossier local Windows est requis pour ce mode natif.'}
Assert-NativeTree $root
Assert-NativeManifest $root $expected
$browser=Join-Path $root 'browser'
$runtime=Join-Path $root 'runtime-native'
New-Item -ItemType Directory -Force -Path $runtime | Out-Null
$lease=[IO.File]::Open((Join-Path $runtime 'session.lock'),[IO.FileMode]::OpenOrCreate,[IO.FileAccess]::ReadWrite,[IO.FileShare]::None)
try {
Assert-NativeTree $root
$proof=Join-Path $root ('RESULTATS-NATIFS\droits-'+[Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $proof | Out-Null
function Read-BrowserAcl {
 foreach($item in @((Get-Item -LiteralPath $browser)) + @(Get-ChildItem -LiteralPath $browser -Recurse -Force)){
  @{path=$item.FullName;sddl=(Get-Acl -LiteralPath $item.FullName).Sddl}
 }
}
Read-BrowserAcl | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath (Join-Path $proof 'avant.json') -Encoding UTF8
# Grant only read/execute on the supplied browser subtree. No ancestor/profile ACL
# changes, no elevation, no removal of explicit deny rules or sandbox flags.
& "$env:WINDIR\System32\icacls.exe" $browser /grant '*S-1-15-2-1:(OI)(CI)(RX)' '*S-1-15-2-2:(OI)(CI)(RX)' /T | Out-File -LiteralPath (Join-Path $proof 'icacls.txt') -Encoding UTF8
$code=$LASTEXITCODE
Read-BrowserAcl | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath (Join-Path $proof 'apres.json') -Encoding UTF8
if($code -ne 0){throw 'Droits non appliques completement ; aucun lancement. Conserver les preuves.'}
Assert-NativeManifest $root $expected
Assert-NativeBrowserPermissions $browser
Write-Host 'Lecture/execution configuree uniquement sur le navigateur fourni. Aucun programme lance.'

}finally{$lease.Dispose()}
