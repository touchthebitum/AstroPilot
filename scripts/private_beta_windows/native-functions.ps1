function Assert-NativeTree([string]$root) {
 $current=$root
 while($current){if((Get-Item -LiteralPath $current -Force).Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Jonction ancetre refusee.'};$parent=Split-Path -Parent $current;if($parent -eq $current){break};$current=$parent}
 $todo=[Collections.Generic.Stack[string]]::new();$todo.Push($root)
 while($todo.Count){$directory=$todo.Pop();foreach($item in (Get-ChildItem -LiteralPath $directory -Force)){if($item.Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Lien interne refuse.'};if($item.PSIsContainer){$todo.Push($item.FullName)}}}
}

function Get-NativeProfileState([string]$profile) {
 if(-not(Test-Path -LiteralPath $profile)){return 'empty'}
 if(-not(Test-Path -LiteralPath $profile -PathType Container)){return 'unrecognized'}
 $entries=@(Get-ChildItem -LiteralPath $profile -Force)
 if(-not $entries.Count){return 'empty'}
 if(Test-Path -LiteralPath (Join-Path $profile 'user_profile.json') -PathType Leaf){
  try{$value=Get-Content -LiteralPath (Join-Path $profile 'user_profile.json') -Raw|ConvertFrom-Json}catch{return 'unrecognized'}
  if($value -is [pscustomobject]){return 'profile'}
 }
 return 'unrecognized'
}
function Assert-NativeManifest([string]$root,[string]$expected) {
$manifest=Get-Content -LiteralPath (Join-Path $root 'manifest.json') -Raw | ConvertFrom-Json
if($manifest.source_sha -cne $expected){throw 'Source incorrecte.'}
if(-not $manifest.files -or -not $manifest.files.'candidate/AstroPilot.exe' -or -not $manifest.files.'browser/chrome.exe'){throw 'Manifeste incomplet.'}
foreach($entry in $manifest.files.PSObject.Properties){
 $name=$entry.Name
 if([IO.Path]::IsPathRooted($name) -or $name.Contains(':') -or $name -match '(^|[\\/])\.\.([\\/]|$)'){throw 'Chemin de manifeste refuse.'}
 if((Get-FileHash -LiteralPath (Join-Path $root $name) -Algorithm SHA256).Hash.ToLowerInvariant() -cne $entry.Value.sha256){throw ('Fichier modifie : '+$name)}
}

}

function Assert-NativeBrowserPermissions([string]$browser) {
 $required=[Security.AccessControl.FileSystemRights]::ReadAndExecute
 foreach($item in @((Get-Item -LiteralPath $browser)) + @(Get-ChildItem -LiteralPath $browser -Recurse -Force)){
  $acl=Get-Acl -LiteralPath $item.FullName
  foreach($sid in @('S-1-15-2-1','S-1-15-2-2')){
   $allowed=$false
   foreach($rule in $acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])){
    if($rule.IdentityReference.Value -ne $sid){continue}
    if($rule.AccessControlType -eq 'Deny' -and ($rule.FileSystemRights -band $required)){throw 'Restriction du navigateur conservee : aucun lancement.'}
    if($rule.AccessControlType -eq 'Allow' -and ($rule.FileSystemRights -band $required) -eq $required){$allowed=$true}
   }
   if(-not $allowed){throw 'Droits Chromium absents. Utiliser PREPARER-NAVIGATEUR-NATIF.cmd pour cette copie uniquement.'}
  }
 }
}

function Read-NativeDirectoryIdentity([string]$directory) {
 if(-not ('NightMeritNativeDirectoryIdentity' -as [type])){Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;
public static class NightMeritNativeDirectoryIdentity {
 [StructLayout(LayoutKind.Sequential)] public struct FileId {public ulong Volume;public ulong Low;public ulong High;}
 [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)] static extern SafeFileHandle CreateFile(string p,uint a,uint s,IntPtr sec,uint mode,uint flags,IntPtr t);
 [DllImport("kernel32.dll",SetLastError=true)] static extern bool GetFileInformationByHandleEx(SafeFileHandle h,int cls,out FileId info,uint size);
 public static string[] Read(string p) {
  using(var h=CreateFile(p,0x80,7,IntPtr.Zero,3,0x02200000,IntPtr.Zero)) {
   if(h.IsInvalid) throw new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error());
   FileId id;if(!GetFileInformationByHandleEx(h,18,out id,24)) throw new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error());
   if(id.High!=0 || id.Low==0) throw new Exception("Identite NTFS non prise en charge : aucun lancement.");
   return new string[]{id.Volume.ToString(System.Globalization.CultureInfo.InvariantCulture),id.Low.ToString(System.Globalization.CultureInfo.InvariantCulture)};
  }
 }
}
'@
 }
 return [NightMeritNativeDirectoryIdentity]::Read($directory)

}
