from pathlib import Path
from datetime import datetime, timezone
import pytest
from astropilot import demo_mode

@pytest.fixture(autouse=True)
def inactive(monkeypatch):
    monkeypatch.setattr(demo_mode, '_active', False)

def test_demo_refuses_existing_real_profile(tmp_path):
    root = tmp_path / 'real';root.mkdir();original=b'{"personal":true}'
    (root/'user_profile.json').write_bytes(original)
    with pytest.raises(ValueError, match='déjà rempli'):
        demo_mode.prepare_profile(root)
    assert not demo_mode.context()['enabled']
    assert (root/'user_profile.json').read_bytes()==original
    assert not (root/demo_mode.MARKER).exists()

def test_demo_is_explicit_and_resumable(tmp_path, monkeypatch):
    monkeypatch.setenv('NIGHTMERIT_DEMO', '1')
    assert not demo_mode.context()['enabled']
    root=tmp_path/'demo';demo_mode.prepare_profile(root)
    assert demo_mode.context()['enabled']
    (root/'user_profile.json').write_text('{}')
    demo_mode.prepare_profile(root)
    assert (root/'user_profile.json').read_text()=='{}'

def test_simulated_weather_has_own_provider_and_current_dates(tmp_path, monkeypatch):
    import astro_score
    monkeypatch.setattr(astro_score.requests, 'get', lambda *a, **k: pytest.fail('Network forbidden in demo'))
    demo_mode.prepare_profile(tmp_path/'demo')
    weather=astro_score.fetch_weather(46.95,7.45)
    assert weather.provider==demo_mode.PROVIDER
    assert weather.valid_from <= datetime.now(timezone.utc) < weather.valid_until
    assert set(weather.payload['hourly']['cloud_cover'])=={0}
    assert set(weather.payload['hourly']['relative_humidity_2m'])=={50}
    assert weather.hour_count==192

def test_demo_localities_are_offline_and_do_not_save_a_profile(tmp_path, monkeypatch):
    from fastapi.testclient import TestClient
    from astropilot.app import create_app

    root = tmp_path / "demo"
    monkeypatch.setenv("ASTROPILOT_DATA_DIR", str(root))
    monkeypatch.setattr("astropilot.location_search.find_locations",
                        lambda _: pytest.fail("Demo must not call the real geocoder"))
    demo_mode.prepare_profile(root)
    with TestClient(create_app()) as client:
        match = client.get("/v1/locations", params={"name": "saxon, suisse"})
        assert match.json() == {
            "provider": "NightMerit — localités de démonstration",
            "results": [{"label": "Saxon — Canton du Valais — Suisse",
                         "latitude": 46.14937, "longitude": 7.17514}],
        }
        assert client.get("/v1/locations", params={"name": "Buttes"}).json()["results"] == []
    assert not (root / "user_profile.json").exists()


def test_invalid_marker_and_relative_path_refused(tmp_path):
    with pytest.raises(ValueError):demo_mode.prepare_profile(Path('relative'))
    root=tmp_path/'bad';root.mkdir();(root/demo_mode.MARKER).write_text('{}')
    with pytest.raises(ValueError):demo_mode.prepare_profile(root)
    assert not demo_mode.context()['enabled']


@pytest.mark.parametrize('port', [18831,18837])
def test_occupied_port_does_not_create_profile_or_open_browser(tmp_path, monkeypatch,port):
    import socket
    root=tmp_path/'must-not-exist'
    monkeypatch.setenv('ASTROPILOT_DATA_DIR',str(root))
    class BusySocket:
        def setsockopt(self, *args): pass
        def bind(self, address):
            assert address==('127.0.0.1',port)
            raise OSError('occupied')
        def close(self): pass
    monkeypatch.setattr(socket,'socket',lambda *a,**k:BusySocket())
    with pytest.raises(SystemExit, match='occupied'):demo_mode.main(port=port,open_browser=False)
    assert not root.exists()
    assert not demo_mode.context()['enabled']


def test_isolated_test_mode_requires_an_explicit_flag(monkeypatch):
    from astropilot import portable_entry
    calls=[]
    monkeypatch.setattr(demo_mode,'main',lambda **kw:calls.append(kw))
    monkeypatch.setattr('sys.argv',['AstroPilot','--demo-isolated-test-18837'])
    assert portable_entry.main()==0
    assert calls==[{'port':18837,'open_browser':False}]


def test_demo_refuses_other_ports_before_creating_profile(tmp_path,monkeypatch):
    root=tmp_path/'must-not-exist'
    monkeypatch.setenv('ASTROPILOT_DATA_DIR',str(root))
    with pytest.raises(SystemExit,match='non autorisé'):demo_mode.main(port=8000)
    assert not root.exists()


@pytest.mark.parametrize('server_error', [KeyboardInterrupt, RuntimeError, SystemExit])
def test_demo_only_swallows_server_keyboard_interrupt(tmp_path, monkeypatch, server_error):
    import socket
    import uvicorn
    import astropilot.app as app_module

    root = tmp_path / 'fictitious'
    monkeypatch.setenv('ASTROPILOT_DATA_DIR', str(root))
    closed = []

    class Listener:
        def setsockopt(self, *args): pass
        def bind(self, address): assert address == ('127.0.0.1', 18837)
        def listen(self, backlog): pass
        def close(self): closed.append(True)

    listener = Listener()

    class Server:
        def __init__(self, config): pass
        def run(self, sockets):
            assert sockets == [listener]
            raise server_error('server stopped')

    monkeypatch.setattr(socket, 'socket', lambda *args, **kwargs: listener)
    monkeypatch.setattr(app_module, 'create_app', lambda: object())
    monkeypatch.setattr(uvicorn, 'Server', Server)
    if server_error is KeyboardInterrupt:
        assert demo_mode.main(port=18837, open_browser=False) is None
    else:
        with pytest.raises(server_error, match='server stopped'):
            demo_mode.main(port=18837, open_browser=False)
    assert closed == [True]
    assert (root / demo_mode.MARKER).is_file()


def test_demo_does_not_swallow_interrupt_before_server_run(tmp_path, monkeypatch):
    import socket

    monkeypatch.setenv('ASTROPILOT_DATA_DIR', str(tmp_path / 'fictitious'))
    closed = []

    class Listener:
        def setsockopt(self, *args): pass
        def bind(self, address): pass
        def listen(self, backlog): pass
        def close(self): closed.append(True)

    def interrupted_profile(root):
        raise KeyboardInterrupt('profile interrupted')

    monkeypatch.setattr(socket, 'socket', lambda *args, **kwargs: Listener())
    monkeypatch.setattr(demo_mode, 'prepare_profile', interrupted_profile)
    with pytest.raises(KeyboardInterrupt, match='profile interrupted'):
        demo_mode.main(port=18837, open_browser=False)
    assert closed == [True]


def test_transfer_to_demo_recreates_identity_after_early_application_import(tmp_path, monkeypatch):
    import json
    import re
    import socket
    import uvicorn
    from fastapi.testclient import TestClient
    import astropilot.app as app_module
    from astropilot.profile_transfer_app import main as transfer_main

    root = tmp_path / 'fictitious'
    root.mkdir()
    (root / demo_mode.MARKER).write_text(json.dumps({'schema': 'nightmerit.demo.v1'}))
    marker_before = (root / demo_mode.MARKER).read_bytes()
    monkeypatch.setenv('ASTROPILOT_DATA_DIR', str(root))
    monkeypatch.delenv('ASTROPILOT_LAUNCH_SESSION', raising=False)
    early_app = app_module.create_app()
    monkeypatch.setattr(app_module, 'app', early_app)
    assert not demo_mode.context()['enabled']
    with TestClient(early_app) as client:
        early_identity = json.loads(client.get('/ui/copy-identity.js').text.split('=', 1)[1].split(';\n', 1)[0])
        assert early_identity['kind'] == 'unidentified'

    with socket.socket() as probe:
        probe.bind(('127.0.0.1', 0))
        port = probe.getsockname()[1]
    if not 20000 <= port <= 65535:
        pytest.skip('System assigned port outside isolated candidate range')
    origin = f'http://127.0.0.1:{port}'
    phases = []

    class Server:
        def __init__(self, config):
            self.app = config.app
            self.should_exit = False

        def run(self, sockets):
            with TestClient(self.app, base_url=origin) as client:
                identity = json.loads(client.get('/ui/copy-identity.js').text.split('=', 1)[1].split(';\n', 1)[0])
                assert identity['kind'] == 'demonstration'
                if not phases:
                    assert not demo_mode.context()['enabled']
                    token = re.search(r'const token="([^"]+)"', client.get('/').text).group(1)
                    reply = client.post('/transfer/open', headers={'X-NightMerit-Transfer': token, 'Origin': origin})
                    assert reply.status_code == 202
                    assert self.should_exit
                    phases.append('assistant')
                else:
                    assert self.app is not early_app
                    assert demo_mode.context()['enabled']
                    assert client.get('/v1/demo-context').json()['weather'] == 'simulated'
                    phases.append('application')

    monkeypatch.setattr(uvicorn, 'Server', Server)
    transfer_main(port=port, open_browser=False, demo=True, isolated_candidate=True)
    assert phases == ['assistant', 'application']
    assert (root / demo_mode.MARKER).read_bytes() == marker_before
    assert not (root / 'user_profile.json').exists()
