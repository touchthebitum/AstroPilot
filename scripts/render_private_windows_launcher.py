"""Render the private Sandbox launcher from reviewed sources, without running it."""
from pathlib import Path
import argparse
import base64
import hashlib
import re

TEMPLATES = Path(__file__).with_name('private_beta_windows')


def render(source_sha: str, output: Path, *, data_mode="isolated", runtime="sandbox", port=33115):
    if not re.fullmatch(r'[0-9a-f]{40}', source_sha):
        raise ValueError('Full lowercase source SHA required')
    if data_mode not in {"stable", "isolated"}:
        raise ValueError("Unknown private data mode")
    if runtime not in {"sandbox", "native"}:
        raise ValueError("Unknown Windows runtime")
    if type(port) is not int or not 20000 <= port <= 65535:
        raise ValueError("Candidate port must be between 20000 and 65535")
    if runtime == "native":
        if data_mode != "isolated":
            raise ValueError("Native launcher supports per-copy isolated data only")
        return render_native(source_sha, output, port)
    # A generated launcher must never overwrite an existing kit or profile.
    output.mkdir(parents=True, exist_ok=False)
    audit = output / 'Audit'
    audit.mkdir()
    for name in ['controller.ps1', 'launch-sandbox.ps1', 'sandbox-start.cmd']:
        text = (TEMPLATES / name).read_text(encoding='utf-8')
        text = text.replace('__SOURCE_SHA__', source_sha).replace('__SOURCE_SHORT__', source_sha[:7]).replace('__DATA_MODE__', data_mode)
        target = audit / name if name.endswith('.ps1') else output / name
        target.write_bytes(text.replace('\r\n', '\n').replace('\n', '\r\n').encode('utf-8'))
    host_hash = hashlib.sha256((audit / 'launch-sandbox.ps1').read_bytes()).hexdigest()
    # Only constant bootstrap code is executable; the host path stays an env value.
    # Verify the reviewed host script before it creates the Sandbox configuration.
    bootstrap = ("$ErrorActionPreference='Stop';"
                 "$script=Join-Path $env:NIGHTMERIT_PRIVATE_KIT 'Audit\\launch-sandbox.ps1';"
                 f"if((Get-FileHash -LiteralPath $script -Algorithm SHA256).Hash.ToLowerInvariant() -cne '{host_hash}')"
                 "{throw 'Lanceur modifie. Extrayez une nouvelle copie du kit.'};"
                 "& ([ScriptBlock]::Create([IO.File]::ReadAllText($script)))")
    for name, mode in [('LANCER-TEST-WINDOWS.cmd', '0'), ('GERER-MES-DONNEES.cmd', '1')]:
        code = "$env:NIGHTMERIT_OPEN_DATA_TRANSFER='" + mode + "';" + bootstrap
        encoded = base64.b64encode(code.encode('utf-16le')).decode('ascii')
        cmd = ('@echo off\r\nset "NIGHTMERIT_PRIVATE_KIT=%~dp0"\r\n'
               f'powershell.exe -NoProfile -EncodedCommand {encoded}\r\nif errorlevel 1 pause\r\n')
        assert max(map(len, cmd.splitlines())) < 8190
        (output / name).write_bytes(cmd.encode('ascii'))
    return output


def render_native(source_sha: str, output: Path, port: int):
    """Stage an opt-in host launcher; never inspect or modify a Windows host."""
    output.mkdir(parents=True, exist_ok=False)
    audit = output / 'Audit'
    audit.mkdir()
    names = ['native-functions.ps1', 'native-controller.ps1', 'native-browser-permissions.ps1']
    hashes = {}
    for name in names:
        source = (TEMPLATES / name).read_text(encoding='utf-8')
        source = source.replace('__SOURCE_SHA__', source_sha).replace('__NATIVE_PORT__', str(port))
        path = audit / name
        path.write_bytes(source.replace('\r\n', '\n').replace('\n', '\r\n').encode('utf-8'))
        hashes[name] = hashlib.sha256(path.read_bytes()).hexdigest()
    bootstrap = ("$ErrorActionPreference='Stop';"
                 "$audit=Join-Path $env:NIGHTMERIT_PRIVATE_KIT 'Audit';")
    for name, digest in hashes.items():
        bootstrap += (f"if((Get-FileHash -LiteralPath (Join-Path $audit '{name}') -Algorithm SHA256)"
                      f".Hash.ToLowerInvariant() -cne '{digest}'){{throw 'Lanceur modifie.'}};")
    for name, invocation in [
        ('LANCER-TEST-WINDOWS.cmd', "& (Join-Path $audit 'native-controller.ps1') -Mode Application"),
        ('GERER-MES-DONNEES.cmd', "& (Join-Path $audit 'native-controller.ps1') -Mode Donnees"),
        ('VERIFIER-COPIE-NATIVE.cmd', "& (Join-Path $audit 'native-controller.ps1') -Mode Verifier"),
        ('PREPARER-NAVIGATEUR-NATIF.cmd', "& (Join-Path $audit 'native-browser-permissions.ps1')"),
    ]:
        # Process-only policy; no registry/persistent policy or elevation change.
        encoded = base64.b64encode((bootstrap + invocation).encode('utf-16le')).decode('ascii')
        cmd = ('@echo off\r\nsetlocal\r\nset "NIGHTMERIT_PRIVATE_KIT=%~dp0"\r\n'
               f'powershell.exe -NoProfile -ExecutionPolicy Bypass -EncodedCommand {encoded}\r\n'
               'if errorlevel 1 pause\r\nendlocal\r\n')
        if max(map(len, cmd.splitlines())) >= 8190:
            raise ValueError('Native bootstrap exceeds Windows command limit')
        (output / name).write_bytes(cmd.encode('ascii'))
    (output / 'LIRE-MOI-NATIF.txt').write_text(
        (TEMPLATES / 'native-readme.txt').read_text(encoding='utf-8').replace('__NATIVE_PORT__', str(port)),
        encoding='utf-8')
    return output


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source-sha', required=True)
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument("--data-mode", choices=["stable", "isolated"], default="isolated")
    parser.add_argument('--runtime', choices=['sandbox', 'native'], default='sandbox')
    parser.add_argument('--port', type=int, default=33115)
    args = parser.parse_args()
    render(args.source_sha, args.output, data_mode=args.data_mode, runtime=args.runtime, port=args.port)


if __name__ == '__main__':
    main()
