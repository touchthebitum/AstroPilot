"""Native per-copy launcher regression: no GUI, weather or real profile access."""
import base64
import hashlib
import json
import os
from pathlib import Path
import runpy
import socket
import subprocess

import pytest

ROOT = Path(__file__).resolve().parents[2]
render = runpy.run_path(str(ROOT / 'scripts/render_private_windows_launcher.py'))['render']
SHA = 'a' * 40


@pytest.mark.parametrize('kwargs', [dict(runtime='other'), dict(runtime='native', data_mode='stable'),
                                      dict(runtime='native', port=19999), dict(port=65536), dict(port=True)])
def test_invalid_native_request_cannot_create_output(tmp_path, kwargs):
    target = tmp_path / 'new kit'
    with pytest.raises(ValueError):
        render(SHA, target, **kwargs)
    assert not target.exists()


def test_native_bootstraps_bind_reviewed_files_and_modes_without_path_code(tmp_path):
    kit = render(SHA, tmp_path / "copie ' & é", runtime='native', port=33116)
    for filename, mode in [('LANCER-TEST-WINDOWS.cmd', 'Application'),
                           ('GERER-MES-DONNEES.cmd', 'Donnees'), ('VERIFIER-COPIE-NATIVE.cmd', 'Verifier'),
                           ('PREPARER-NAVIGATEUR-NATIF.cmd', None)]:
        cmd = (kit / filename).read_text()
        code = base64.b64decode(cmd.split('-EncodedCommand ')[1].splitlines()[0]).decode('utf-16le')
        assert str(kit) not in code
        assert '$env:NIGHTMERIT_PRIVATE_KIT' in code
        for script in (kit / 'Audit').glob('*.ps1'):
            assert hashlib.sha256(script.read_bytes()).hexdigest() in code
        assert f'-Mode {mode}' in code if mode else 'native-browser-permissions.ps1' in code
        assert max(map(len, cmd.splitlines())) < 8190
    assert not (kit / 'Audit/launch-sandbox.ps1').exists()
    assert not (kit / 'DONNEES-FICTIVES').exists()
    assert '__NATIVE_PORT__' not in (kit / 'Audit/native-controller.ps1').read_text()
    before = {str(p): p.read_bytes() for p in kit.rglob('*') if p.is_file()}
    with pytest.raises(FileExistsError):
        render(SHA, kit, runtime='native')
    assert before == {str(p): p.read_bytes() for p in kit.rglob('*') if p.is_file()}


def test_sandbox_remains_default_and_native_does_not_disable_browser_protections(tmp_path):
    kit = render(SHA, tmp_path / 'sandbox')
    assert (kit / 'Audit/launch-sandbox.ps1').exists()
    native = render(SHA, tmp_path / 'native', runtime='native')
    controller = (native / 'Audit/native-controller.ps1').read_text()
    for unsafe in ['--no-sandbox', '--disable-web-security', '/transfer/restore', '/transfer/preview']:
        assert unsafe not in controller
    assert controller.index('Assert-NativeBrowserPermissions') < controller.index('[Diagnostics.Process]::Start')
    assert controller.index("if($Mode -eq 'Verifier')") < controller.index('New-Item')


native_only = pytest.mark.skipif(os.name != 'nt', reason='Requires Windows PowerShell, NTFS and Windows ACLs')


def ps(code, *, kit):
    # Python launched by pwsh inherits its PowerShell 7 module paths. Windows
    # PowerShell 5.1 must rebuild its own paths to load Security/Get-Acl.
    # Filter case-insensitively: os.environ keys are uppercased on Windows.
    env = {key: value for key, value in os.environ.items() if key.casefold() != 'psmodulepath'}
    env['NM_NATIVE_TEST_KIT'] = str(kit)
    result = subprocess.run(['powershell.exe', '-NoProfile', '-NonInteractive', '-Command',
                             "$ErrorActionPreference='Stop';$kit=$env:NM_NATIVE_TEST_KIT;" + code],
                            capture_output=True, text=True, encoding='utf-8', errors='replace', env=env, timeout=60)
    assert result.returncode == 0, result.stdout + result.stderr
    return result.stdout.strip()


@pytest.fixture
def native_kit(tmp_path):
    with socket.socket() as sock:
        sock.bind(('127.0.0.1', 0))
        port = sock.getsockname()[1]
    kit = render(SHA, tmp_path / "copie ' & é", runtime='native', port=port)
    for relative in ['candidate/AstroPilot.exe', 'browser/chrome.exe', 'browser/sub/resource.pak']:
        path = kit / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(b'inert fixture - never executable')
    files = {p.relative_to(kit).as_posix(): {'sha256': hashlib.sha256(p.read_bytes()).hexdigest()}
             for p in kit.rglob('*') if p.is_file()}
    (kit / 'manifest.json').write_text(json.dumps({'source_sha': SHA, 'files': files}))
    return kit


@native_only
@pytest.mark.parametrize('state', ['missing', 'empty', 'restored', 'unknown', 'broken-json'])
def test_native_parser_and_profile_state_are_read_only(native_kit, state):
    profile = native_kit / 'DONNEES-FICTIVES/profil'
    if state != 'missing':
        profile.mkdir(parents=True)
    if state == 'restored':
        (profile / 'user_profile.json').write_text('{"projects":{},"location":{}}')
    elif state == 'unknown':
        (profile / 'keep.txt').write_text('preserve')
    elif state == 'broken-json':
        (profile / 'user_profile.json').write_text('{')
    before = {p.relative_to(native_kit): p.read_bytes() for p in native_kit.rglob('*') if p.is_file()}
    code = r"""
foreach($file in (Get-ChildItem -LiteralPath (Join-Path $kit 'Audit') -Filter *.ps1)){
 $tokens=$null;$errors=$null
 [Management.Automation.Language.Parser]::ParseFile($file.FullName,[ref]$tokens,[ref]$errors)|Out-Null
 if($errors.Count){throw ($errors|Out-String)}
}
. (Join-Path $kit 'Audit/native-functions.ps1')
Assert-NativeTree $kit
Get-NativeProfileState (Join-Path $kit 'DONNEES-FICTIVES/profil')
"""
    expected = {'missing': 'empty', 'empty': 'empty', 'restored': 'profile', 'unknown': 'unrecognized',
                'broken-json': 'unrecognized'}[state]
    assert ps(code, kit=native_kit) == expected
    assert before == {p.relative_to(native_kit): p.read_bytes() for p in native_kit.rglob('*') if p.is_file()}


@native_only
def test_native_filesystem_identity_matches_python_stat(native_kit):
    result = ps(r". (Join-Path $kit 'Audit/native-functions.ps1');Read-NativeDirectoryIdentity $kit|ConvertTo-Json", kit=native_kit)
    device, inode = map(int, json.loads(result))
    info = native_kit.stat(follow_symlinks=False)
    assert (device, inode) == (info.st_dev, info.st_ino)


@native_only
def test_browser_acl_preparation_preserves_content_and_other_acls_and_verifier_launches_nothing(native_kit):
    profile = native_kit / 'DONNEES-FICTIVES/profil'
    profile.mkdir(parents=True)
    (profile / 'user_profile.json').write_text('{"projects":{},"location":{}}')
    before = {p.relative_to(native_kit): p.read_bytes() for p in native_kit.rglob('*') if p.is_file()}
    result = ps(r"""
$parentBefore=(Get-Acl -LiteralPath (Split-Path -Parent $kit)).Sddl
$kitBefore=(Get-Acl -LiteralPath $kit).Sddl
$profileBefore=(Get-Acl -LiteralPath (Join-Path $kit 'DONNEES-FICTIVES/profil')).Sddl
& (Join-Path $kit 'Audit/native-browser-permissions.ps1') 6>$null | Out-Null
$runtimeBefore=@(Get-ChildItem -LiteralPath (Join-Path $kit 'runtime-native') -Recurse -Force | Select-Object -ExpandProperty FullName)
& (Join-Path $kit 'Audit/native-controller.ps1') -Mode Verifier|Out-Null
$runtimeAfter=@(Get-ChildItem -LiteralPath (Join-Path $kit 'runtime-native') -Recurse -Force | Select-Object -ExpandProperty FullName)
@{parent_same=($parentBefore -ceq (Get-Acl -LiteralPath (Split-Path -Parent $kit)).Sddl);
 kit_same=($kitBefore -ceq (Get-Acl -LiteralPath $kit).Sddl);
 profile_same=($profileBefore -ceq (Get-Acl -LiteralPath (Join-Path $kit 'DONNEES-FICTIVES/profil')).Sddl);
 no_runtime_change=(@(Compare-Object $runtimeBefore $runtimeAfter).Count -eq 0);
 no_browser_profile=(-not(Test-Path -LiteralPath (Join-Path $kit 'browser-profile-native')))}|ConvertTo-Json
""", kit=native_kit)
    assert all(json.loads(result).values())
    assert all((native_kit / path).read_bytes() == content for path, content in before.items())


@native_only
def test_shell_local_appdata_resolves_inside_fresh_isolated_profile(tmp_path):
    kit = render(SHA, tmp_path / 'fresh native copy', runtime='native')
    controller = (kit / 'Audit/native-controller.ps1').read_text()
    begin = controller.index(" foreach($key in @('HOME','USERPROFILE'")
    end = controller.index(" foreach($key in @('XDG_CACHE_HOME','XDG_CONFIG_HOME'))", begin)
    code = "$root=$kit;$start=[Diagnostics.ProcessStartInfo]::new();" + controller[begin:end]
    code += r"""
$child = Join-Path $kit 'probe.ps1'
@'
Add-Type -TypeDefinition 'using System;using System.Text;using System.Runtime.InteropServices;public static class FolderProbe{[DllImport("shell32.dll",CharSet=CharSet.Unicode)] public static extern int SHGetFolderPath(IntPtr w,int f,IntPtr t,uint flags,StringBuilder b);}'
$b=New-Object Text.StringBuilder 1024
$hr=[FolderProbe]::SHGetFolderPath([IntPtr]::Zero,28,[IntPtr]::Zero,0,$b)
if($hr -ne 0){throw "Shell folder failure $hr"}
$expected=Join-Path $env:USERPROFILE 'AppData\Local'
if($b.ToString() -cne $expected -or -not(Test-Path -LiteralPath $expected)){throw 'Shell folder escaped isolated profile or missing'}
Write-Output 'SHELL_FOLDER_OK'
'@ | Set-Content -LiteralPath $child -Encoding UTF8
$start.FileName='powershell.exe';$start.UseShellExecute=$false;$start.RedirectStandardOutput=$true;$start.RedirectStandardError=$true
$start.Arguments='-NoProfile -NonInteractive -ExecutionPolicy Bypass -File "'+$child+'"'
$p=[Diagnostics.Process]::Start($start);$out=$p.StandardOutput.ReadToEnd();$err=$p.StandardError.ReadToEnd();$p.WaitForExit()
if($p.ExitCode -ne 0){throw $err}
Write-Output $out
"""
    assert 'SHELL_FOLDER_OK' in ps(code, kit=kit)
