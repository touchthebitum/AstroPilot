"""Windows display identity is bound to validated launcher provenance only."""
import json
import os
from pathlib import Path
import shutil
import subprocess

import pytest
from fastapi.testclient import TestClient

from astropilot.copy_identity import capture_copy_identity, identity_script
from astropilot.private_kit_context import ENVIRONMENT_KEY, GUEST_DATA, STABLE_GUEST_DATA

BUILD = 'abcdef0'
SHA = BUILD + '1' * 33


def context(*, stable=False, name='NM-Pilote-C'):
    kit = 'C:\\Tests été & famille\\' + name
    value = {'schema': 'nightmerit.private_copy_context.v2' if stable else
             'nightmerit.private_copy_context.v1', 'source_sha': SHA,
             'host_kit_directory': kit, 'host_results_directory': kit + r'\RESULTATS',
             'guest_data_directory': str(STABLE_GUEST_DATA if stable else GUEST_DATA)}
    if stable:
        value['host_data_directory'] = r'C:\Users\Tester\AppData\Local\NightMerit\PrivateBeta\profil'
    return value


def identify(monkeypatch, value, *, build=BUILD, data=str(GUEST_DATA), demonstration=False):
    monkeypatch.setenv(ENVIRONMENT_KEY, json.dumps(value))
    return capture_copy_identity(None, build=build, data_directory=data,
                                 demonstration=demonstration)


@pytest.mark.parametrize('stable', [False, True])
def test_distinct_copies_keep_their_launcher_name_without_profile_or_host_reads(monkeypatch, stable):
    def forbidden(*args, **kwargs):
        raise AssertionError('Copy banner must not read host files or profile contents')
    monkeypatch.setattr(Path, 'open', forbidden)
    monkeypatch.setenv('NIGHTMERIT_COPY_KIND', 'personal')
    for name in ['NM-Pilote-B', 'NM-Pilote-C', 'Copie été & <test>']:
        identity = identify(monkeypatch, context(stable=stable, name=name),
                            data=str(STABLE_GUEST_DATA if stable else GUEST_DATA))
        assert identity == {'kind': 'private_stable' if stable else 'private_isolated',
                            'label': 'Bêta privée Windows' if stable else 'Essai isolé Windows',
                            'name': name}


@pytest.mark.parametrize('mutation', [
    {'schema': 'unknown'}, {'source_sha': 'b' * 40},
    {'host_results_directory': r'C:\Other\RESULTATS'},
    {'host_kit_directory': r'C:\Tests\..\Other'},
    {'guest_data_directory': r'C:\Other\profil'},
])
def test_invalid_provenance_never_identifies_a_copy(monkeypatch, mutation):
    value = context(); value.update(mutation)
    assert identify(monkeypatch, value)['kind'] == 'unidentified'


def test_other_build_or_profile_and_missing_context_remain_unknown(monkeypatch):
    assert identify(monkeypatch, context(), build='1234567')['kind'] == 'unidentified'
    assert identify(monkeypatch, context(), data=r'C:\Other\profil')['kind'] == 'unidentified'
    monkeypatch.delenv(ENVIRONMENT_KEY, raising=False)
    assert capture_copy_identity(None, build=BUILD, data_directory=str(GUEST_DATA))['kind'] == 'unidentified'


def test_explicit_demonstration_and_mac_session_keep_precedence(monkeypatch, tmp_path):
    from astropilot.launcher_context import LaunchSession
    assert identify(monkeypatch, context(), demonstration=True)['kind'] == 'demonstration'
    monkeypatch.setenv('NIGHTMERIT_COPY_KIND', 'personal')
    session = LaunchSession('c' * 64, str(tmp_path / 'Mac personnel'),
                            str(tmp_path / 'Mac personnel/DONNEES-PERSONNELLES/profil'), 1, 2)
    identity = capture_copy_identity(session, build=BUILD, data_directory=str(GUEST_DATA))
    assert identity == {'kind': 'personal', 'label': 'Personnel', 'name': 'Mac personnel'}


@pytest.mark.skipif(os.name != 'nt', reason='Native Windows guest path and API startup')
@pytest.mark.parametrize('assistant', [False, True])
@pytest.mark.parametrize('stable', [False, True])
def test_native_windows_api_captures_identity_once_without_initializing_profile(monkeypatch, assistant, stable):
    from astropilot.app import create_app
    from astropilot.profile_transfer_app import create_transfer_app
    import astropilot.demo_mode as demo_mode
    monkeypatch.setattr(demo_mode, '_active', False)
    monkeypatch.delenv('ASTROPILOT_LAUNCH_SESSION', raising=False)
    monkeypatch.setenv('ASTROPILOT_BUILD_COMMIT', BUILD)
    data = str(STABLE_GUEST_DATA if stable else GUEST_DATA)
    monkeypatch.setenv('ASTROPILOT_DATA_DIR', data)
    monkeypatch.setenv(ENVIRONMENT_KEY, json.dumps(context(stable=stable)))
    # App construction and identity routes must not create or inspect a profile.
    def forbidden(*args, **kwargs):
        raise AssertionError('Identity must not initialize profile storage')
    monkeypatch.setattr(Path, 'mkdir', forbidden)
    app = create_transfer_app(directory=data, origin='http://testserver') if assistant else create_app()
    api = TestClient(app)
    first = api.get('/ui/copy-identity.js')
    assert first.status_code == 200 and first.headers['cache-control'] == 'no-store'
    payload = json.loads(first.text.split('=', 1)[1].split(';\n', 1)[0])
    assert payload['name'] == 'NM-Pilote-C'
    assert payload['kind'] == ('private_stable' if stable else 'private_isolated')
    monkeypatch.setenv(ENVIRONMENT_KEY, json.dumps(context(name='Other restored copy')))
    assert api.get('/ui/copy-identity.js').text == first.text
    if not assistant:
        assert api.get('/v1/data-context').json()['copy_identity'] == payload


@pytest.mark.parametrize('stable', [False, True])
def test_delivered_banner_renders_windows_mode_and_name_as_text(monkeypatch, stable):
    identity = identify(monkeypatch, context(stable=stable, name='C été & <test>'),
                        data=str(STABLE_GUEST_DATA if stable else GUEST_DATA))
    code = identity_script(identity)
    program = r'''
const vm=require('node:vm'),assert=require('node:assert/strict');
function element(){return {children:[],dataset:{},setAttribute(){},append(...items){this.children.push(...items);}};}
let banner;
const ctx={document:{readyState:'complete',head:{append(){}},body:{prepend(b){banner=b;}},
getElementById(){return null;},createElement:element,createTextNode(text){return {textContent:text};}}};
vm.runInNewContext(CODE,ctx);
assert.equal(banner.dataset.copyKind,EXPECTED.kind);
assert.equal(banner.children[0].children[1].textContent,EXPECTED.label);
assert.equal(banner.children[1].textContent,EXPECTED.name);
assert.equal(banner.children[1].innerHTML,undefined);
'''.replace('CODE', json.dumps(code)).replace('EXPECTED', json.dumps(identity))
    result = subprocess.run([shutil.which('node'), '-'], input=program, text=True,
                            capture_output=True, timeout=30)
    assert result.returncode == 0, result.stdout + result.stderr
