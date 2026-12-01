param([ValidateSet('Verifier','Donnees','Application')][string]$Mode='Verifier')
$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot 'native-functions.ps1')
$expected='__SOURCE_SHA__'
$port=__NATIVE_PORT__
$root=[IO.Path]::GetFullPath((Split-Path -Parent $PSScriptRoot)).TrimEnd('\')
if($env:OS -ne 'Windows_NT'){throw 'Windows requis.'}
if($root -notmatch '^[A-Za-z]:\\'){throw 'Un dossier local Windows est requis pour ce mode natif.'}
$profile=Join-Path $root 'DONNEES-FICTIVES\profil'
$runtime=Join-Path $root 'runtime-native'
$browserProfile=Join-Path $root 'browser-profile-native'
function Assert-Port {
 $listener=[Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback,$port)
 try{$listener.Start()}finally{$listener.Stop()}
}
function Stop-Owned($process){
 if($null -ne $process -and -not $process.HasExited){
  & "$env:WINDIR\System32\taskkill.exe" /PID $process.Id /T /F | Out-Null
  $process.WaitForExit(15000) | Out-Null
  if(-not $process.HasExited){throw 'Arret de processus non confirme.'}
 }
}
Assert-NativeTree $root
Assert-NativeManifest $root $expected
Assert-Port
Assert-NativeBrowserPermissions (Join-Path $root 'browser')
$initialState=Get-NativeProfileState $profile
if($initialState -eq 'unrecognized'){throw 'Profil non reconnu : extraire une nouvelle copie, aucune donnee effacee.'}
if($Mode -eq 'Application' -and $initialState -ne 'profile'){throw 'Ouvrir GERER-MES-DONNEES.cmd pour restaurer dans cette copie vide.'}
$report=[ordered]@{source_sha=$expected;root=$root;profile=$profile;browser_profile=$browserProfile;port=$port;mode=$Mode;manifest_verified=$true;port_available_at_check=$true;launched=$false;environment_scope='child_process_only';no_persistent_security_policy_change=$true}
if($Mode -eq 'Verifier'){$report | ConvertTo-Json -Depth 5;return}
$lock=$null;$appProcess=$null;$browserProcess=$null
try{
 New-Item -ItemType Directory -Force -Path $runtime | Out-Null
 $lock=[IO.File]::Open((Join-Path $runtime 'session.lock'),[IO.FileMode]::OpenOrCreate,[IO.FileAccess]::ReadWrite,[IO.FileShare]::None)
 Assert-NativeTree $root;Assert-Port
 $start=[Diagnostics.ProcessStartInfo]::new();$start.FileName=Join-Path $root 'candidate\AstroPilot.exe';$start.WorkingDirectory=$root;$start.UseShellExecute=$false
 foreach($key in @($start.EnvironmentVariables.Keys)){if($key -match '^(ASTROPILOT_|NIGHTMERIT_|FIELD_LAB_|PYTHON|XDG_)' -or $key -in @('HTTP_PROXY','HTTPS_PROXY','ALL_PROXY','NO_PROXY','REQUESTS_CA_BUNDLE','CURL_CA_BUNDLE','SSL_CERT_FILE','SSL_CERT_DIR','BROWSER')){$start.EnvironmentVariables.Remove($key)}}
 foreach($key in @('HOME','USERPROFILE','APPDATA','LOCALAPPDATA','TEMP','TMP','TMPDIR','XDG_CACHE_HOME','XDG_CONFIG_HOME','XDG_DATA_HOME','MPLCONFIGDIR')){$folder=Join-Path $root ('ENVIRONNEMENT\'+$key);New-Item -ItemType Directory -Force -Path $folder | Out-Null;$start.EnvironmentVariables[$key]=$folder}
 $isolatedHome=$start.EnvironmentVariables['USERPROFILE']
 # Windows Shell resolves these under USERPROFILE independently of APPDATA variables.
 # Chromium needs Local to exist before it can create the network AppContainer.
 foreach($relative in @('AppData\Local','AppData\Roaming')){New-Item -ItemType Directory -Force -Path (Join-Path $isolatedHome $relative) | Out-Null}
 $start.EnvironmentVariables['HOMEDRIVE']=[IO.Path]::GetPathRoot($isolatedHome).TrimEnd('\')
 $start.EnvironmentVariables['HOMEPATH']=$isolatedHome.Substring(2)
 foreach($key in @('XDG_CACHE_HOME','XDG_CONFIG_HOME')){New-Item -ItemType Directory -Force -Path (Join-Path $start.EnvironmentVariables[$key] 'astropy') | Out-Null}
 $start.EnvironmentVariables['ASTROPILOT_DATA_DIR']=$profile
 # Read-only native filesystem identity, matching CPython 3.13 FILE_ID_INFO.
 $env:TEMP=$start.EnvironmentVariables['TEMP'];$env:TMP=$start.EnvironmentVariables['TMP']
 $fileIdentity=Read-NativeDirectoryIdentity $root
 $rng=[Security.Cryptography.RandomNumberGenerator]::Create();$random=New-Object byte[] 32;$rng.GetBytes($random);$rng.Dispose()
 $sessionId=([BitConverter]::ToString($random)).Replace('-','').ToLowerInvariant()
 $sessionJson='{"session_id":"'+$sessionId+'","kit_directory":'+(ConvertTo-Json -InputObject $root -Compress)+',"data_directory":'+(ConvertTo-Json -InputObject $profile -Compress)+',"kit_device":'+$fileIdentity[0]+',"kit_inode":'+$fileIdentity[1]+'}'
 $start.EnvironmentVariables['ASTROPILOT_LAUNCH_SESSION']=$sessionJson
 $start.EnvironmentVariables['NIGHTMERIT_COPY_KIND']='fictitious'
 $start.EnvironmentVariables['NIGHTMERIT_PRIVATE_COPY_CONTEXT']='{"schema":"unavailable"}'

 $start.Arguments=if($Mode -eq 'Donnees'){"--isolated-data-transfer $port"}else{"--isolated-test-server $port"}
 $start.RedirectStandardOutput=$false;$start.RedirectStandardError=$false
 $appProcess=[Diagnostics.Process]::Start($start)
 $http=[Net.WebClient]::new();$http.Proxy=$null;$ready=$false
 try{
  for($n=0;$n -lt 120;$n++){
   if($appProcess.HasExited){throw 'Application arretee avant disponibilite.'}
   try{$identity=$http.DownloadString("http://127.0.0.1:$port/v1/runtime-identity") | ConvertFrom-Json}catch{Start-Sleep -Milliseconds 500;continue}
   if($identity.build -cne $expected.Substring(0,7) -or $identity.version -ne '1.0.0b8' -or $identity.architecture -ne 'x86_64'){throw 'Identite application incorrecte.'}
   $owners=@(Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction Stop | Select-Object -ExpandProperty OwningProcess -Unique)
   if($owners.Count -ne 1){throw 'Proprietaire serveur ambigu.'}
   $owner=[int]$owners[0];$owned=$false
   for($depth=0;$depth -lt 10 -and $owner -gt 0;$depth++){if($owner -eq $appProcess.Id){$owned=$true;break};$proc=Get-CimInstance Win32_Process -Filter "ProcessId=$owner";if(-not $proc){break};$owner=[int]$proc.ParentProcessId}
   if(-not $owned){throw 'Serveur etranger : aucune ouverture.'};$ready=$true;break
  }
 }finally{$http.Dispose()}
 if(-not $ready){throw 'Delai de lancement depasse.'}
 $checkHttp=[Net.WebClient]::new();$checkHttp.Proxy=$null
 try{
  $context=$checkHttp.DownloadString("http://127.0.0.1:$port/v1/launcher-context")|ConvertFrom-Json
  if($Mode -eq 'Donnees'){
   $status=$checkHttp.DownloadString("http://127.0.0.1:$port/transfer/status")|ConvertFrom-Json
   if($status.state -ne $initialState){throw 'Etat du profil modifie pendant le lancement.'}
  }else{
   $configuration=$checkHttp.DownloadString("http://127.0.0.1:$port/v1/configuration")|ConvertFrom-Json
   if(-not $configuration.configured){throw 'Profil restaure non configure.'}
   $status=@{state='profile';configured=$true}
  }
  $scriptText=$checkHttp.DownloadString("http://127.0.0.1:$port/ui/copy-identity.js")
  $identityLine=($scriptText -split "`n")[0]
  $copyIdentity=($identityLine -replace '^globalThis.NightMeritCopyIdentity=','' -replace ';$','')|ConvertFrom-Json
  if($context.status -ne 'managed' -or $context.location_status -ne 'available' -or $context.session_id -ne $sessionId){throw 'Identite reelle du dossier non validee par le programme.'}
  if($copyIdentity.kind -ne 'fictitious' -or $copyIdentity.name -ne (Split-Path -Leaf $root)){throw 'Banniere ou profil inattendu.'}
  @{checked_at=(Get-Date).ToString('o');context=$context;copy_identity=$copyIdentity;profile=$profile;status=$status;file_identity=$fileIdentity;build=$expected.Substring(0,7)}|ConvertTo-Json -Depth 8|Set-Content -LiteralPath (Join-Path $runtime 'IDENTIFICATION-VERIFIEE.json') -Encoding UTF8
 }finally{$checkHttp.Dispose()}

 $browser=[Diagnostics.ProcessStartInfo]::new();$browser.FileName=Join-Path $root 'browser\chrome.exe';$browser.WorkingDirectory=$root;$browser.UseShellExecute=$false
 foreach($key in @($start.EnvironmentVariables.Keys)){$browser.EnvironmentVariables[$key]=$start.EnvironmentVariables[$key]}
 $downloads=Join-Path $root 'RESULTATS-NATIFS\SAUVEGARDES';New-Item -ItemType Directory -Force -Path $downloads | Out-Null
 $preferences=Join-Path $browserProfile 'Default\Preferences';if(-not(Test-Path -LiteralPath $preferences)){New-Item -ItemType Directory -Force -Path (Split-Path -Parent $preferences) | Out-Null;@{download=@{default_directory=$downloads;prompt_for_download=$false}} | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath $preferences -Encoding UTF8}
 $browser.Arguments='--enable-logging --v=1 --log-file="'+(Join-Path $runtime 'chromium.log')+'" --no-first-run --no-default-browser-check --disable-background-networking --disable-sync --disable-gpu --user-data-dir="'+$browserProfile+'" http://127.0.0.1:'+ $port +'/'
 $environment=[ordered]@{}
 foreach($key in @('HOME','USERPROFILE','HOMEDRIVE','HOMEPATH','APPDATA','LOCALAPPDATA','XDG_CACHE_HOME','XDG_CONFIG_HOME','ASTROPILOT_DATA_DIR')){$environment[$key]=$start.EnvironmentVariables[$key]}
 $environment | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $runtime 'environment.json') -Encoding UTF8
 $browserProcess=[Diagnostics.Process]::Start($browser)
 $report.launched=$true;$report | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath (Join-Path $runtime 'session.json') -Encoding UTF8
 Write-Host ('Copie isolee active. Donnees : '+$profile)
 Write-Host 'Aucune recherche meteo ni seance a lancer. Entree termine cette copie.'
 Read-Host | Out-Null
}finally{
 try{if($null -ne $browserProcess -and -not $browserProcess.HasExited){[void]$browserProcess.CloseMainWindow();[void]$browserProcess.WaitForExit(5000)};Stop-Owned $browserProcess}finally{try{Stop-Owned $appProcess}finally{if($null -ne $lock){$lock.Dispose()}}}
}
