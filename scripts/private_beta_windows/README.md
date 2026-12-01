# Private Windows Sandbox launcher

These are the canonical reviewed templates for the private kits. They are not
an installer and are never executed by the application or by Python tests.

After verifying that the application candidate was built from the approved
full commit SHA, generate a new launcher in a **new** staging directory:

```text
python scripts/render_private_windows_launcher.py --source-sha FULL_APPROVED_SHA --output NEW_STAGING_DIRECTORY
```

Copy the resulting `Audit/controller.ps1`, `Audit/launch-sandbox.ps1`,
`sandbox-start.cmd`, `LANCER-TEST-WINDOWS.cmd` and `GERER-MES-DONNEES.cmd` into the new kit **before**
creating its manifest/ZIP. Do not reuse old launcher copies. Keep the existing
browser/application integrity checks, profile-source marker and result-export
restrictions in the private-kit assembler. The CMD bootstrap verifies the host
script hash before executing it. Its short encoded bootstrap does not embed
host paths or risk the Windows command-line length limit.

The host passes a Base64 **data argument** through the fixed Sandbox startup
command. Unicode, spaces, quotes and shell metacharacters in the host folder
never become executable text. The two existing Sandbox folder mappings stay
unchanged. No extra host file or mapping is added.

The Sandbox controller validates the schema, full source SHA, absolute paths
and host-kit/RESULTATS relationship before passing display-only JSON to the
application in `NIGHTMERIT_PRIVATE_COPY_CONTEXT`. The app validates it again
against its runtime build and actual guest data path. The app must never use
host paths to choose a profile, open a file, launch a command or import data.

The main application and offline assistant capture this validated context at
startup for their copy banner: `Essai isolé Windows` for the per-kit profile,
or `Bêta privée Windows` for explicit stable storage, followed by the host kit
folder name. These labels describe the launcher storage mode, not whether the
restored records are fictitious or personal, nor the current weather mode.
Invalid context remains unidentified. Mac managed-session identity is unchanged.

If context is absent or malformed, the actual profile remains unchanged and
the app explicitly reports that host copy identification is unavailable.
Context is not included in the exported operator report. As before, the WSB
configuration contains the host paths needed for mapping and stays local.

`test_context.ps1` runs only the pure context functions under native Windows
PowerShell 5.1. It does not launch Sandbox, start the app, read a profile or
write a host folder. Native CI also tests the Python validator and API.

The second CMD entry point selects the separate offline data assistant through a
fixed mode argument, independent of display-only host context. Both bootstrap
scripts verify the same reviewed host script. Assistant downloads persist in
host `RESULTATS/SAUVEGARDES`. See [backup workflow](../../docs/profile-backup.md).

## Optional native isolated candidate

To stage a **new**, per-copy native candidate launcher, use:

```text
python scripts/render_private_windows_launcher.py --source-sha FULL_APPROVED_SHA --output NEW_STAGING_DIRECTORY --runtime native --port 33115
```

The Sandbox mode remains the default. Native mode rejects `--data-mode stable`.
Package the generated files before creating the normal source/file manifest;
`candidate/AstroPilot.exe` and `browser/chrome.exe` are mandatory entries.
The script does not build an executable, edit an existing kit, or access a host.
A changed source candidate must carry its own actual commit SHA; do not label
modified sources or untested output as the original qualified 33b57be build.

Native sessions use a fresh `ASTROPILOT_LAUNCH_SESSION` tied to the directory's
Windows `FILE_ID_INFO`, plus the explicit per-copy data directory. A valid
restored profile is accepted by both entry points. Empty application startup
points to the transfer assistant; unknown contents are preserved and refused.
No HTTP restore/collection request is issued by the controller.

The separate, explicit browser preparation command grants read/execute to
`S-1-15-2-1` and `S-1-15-2-2` only within the bundled browser subtree, records
ACLs, and rechecks payload hashes. It does not remove deny rules or alter parent
or data-directory ACLs. Native startup checks these rights before launching.
Chromium sandbox flags remain enabled. A local Windows execution-policy bypass
is process-scoped in the fixed bootstrap; it changes no persistent policy.
Native PowerShell/NTFS/ACL tests require Windows; Mac tests do not establish
native qualification. The existing J trials are supporting evidence only.

Before starting either native child, the controller prepares `AppData/Local`
and `AppData/Roaming` below its isolated `USERPROFILE`. Windows Shell resolves
these known folders separately from the `LOCALAPPDATA`/`APPDATA` environment
variables. A missing Local directory prevented Chromium's network AppContainer
from starting in the first-launch trials. This preparation adds no ACL grant
and does not use the personal profile or disable the network sandbox.
See [native launch evidence](../../docs/audits/2026-12-01-windows-native-launcher.txt)
for the N/O results and remaining qualification limits.
