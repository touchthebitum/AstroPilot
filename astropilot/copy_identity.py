"""Copy identity uses launcher metadata or explicit demo runtime, never forecast or profile data."""
import json
import os
from pathlib import Path, PureWindowsPath

COPY_KIND_ENV = 'NIGHTMERIT_COPY_KIND'
COPY_LABELS = {'personal': 'Personnel', 'fictitious': 'Essai fictif'}


def capture_copy_identity(session, *, demonstration=False, build=None, data_directory=None):
    kind = os.environ.get(COPY_KIND_ENV) if session else None
    from astropilot.real_weather_context import current
    real = current()
    if (session is not None and kind == 'fictitious' and real is not None
            and real.session_id == session.session_id and not demonstration):
        return {'kind': 'fictitious', 'weather_mode': 'real',
                'label': 'Essai fictif — prévisions réelles',
                'name': Path(session.kit_directory).name}
    # Windows Sandbox supplies a separate, display-only provenance contract.
    # It cannot use the Mac LaunchSession's filesystem identity or host layout.
    # Never classify restored contents as personal/fictitious, or use host paths
    # as storage destinations. Bind the metadata to this build and guest profile.
    if session is None and not demonstration and build is not None and data_directory is not None:
        from astropilot.private_kit_context import ENVIRONMENT_KEY, private_kit_context
        context = private_kit_context(os.environ.get(ENVIRONMENT_KEY),
                                      build=build, data_directory=data_directory)
        if context['status'] == 'provided_by_launcher':
            host = context['host']
            stable = host.get('storage_mode') == 'stable_private_beta'
            return {'kind': 'private_stable' if stable else 'private_isolated',
                    'label': 'Bêta privée Windows' if stable else 'Essai isolé Windows',
                    'name': PureWindowsPath(host['kit_directory']).name}
    # Explicit runtime mode, not inferred from forecast content or restored files.
    if session is None and demonstration is True:
        return {'kind': 'demonstration', 'label': 'Essai fictif — météo simulée',
                'name': 'Démonstration locale — données fictives uniquement'}
    identified = kind in COPY_LABELS
    return {'kind': kind if identified else 'unidentified',
            'label': COPY_LABELS[kind] if identified else 'Copie non identifiée',
            'name': Path(session.kit_directory).name if session else None}


def identity_script(identity):
    # External JavaScript plus textContent avoids interpreting folder names as HTML.
    prefix = 'globalThis.NightMeritCopyIdentity=' + json.dumps(identity, ensure_ascii=True) + ';\n'
    return prefix + (Path(__file__).with_name('web') / 'copy-identity.js').read_text(encoding='utf-8')
