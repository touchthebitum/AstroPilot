"""Separate offline data assistant. Not mounted in the observing application."""
import asyncio
import hashlib
import os
from datetime import datetime, timezone
from pathlib import Path
import secrets
import socket
import threading
import time
from urllib.parse import urlsplit, unquote
import webbrowser

from fastapi import FastAPI, Request
from fastapi.responses import HTMLResponse, JSONResponse, Response
from starlette.background import BackgroundTask

from astropilot.profile_backup import (BackupError, MAX_ARCHIVE, create_backup,
                                      inspect_backup, inspect_backup_for_review, restore_empty, profile_state)
from astropilot.user_profile import get_user_data_dir

MESSAGES = {
    "backup_no_user_data": "Cette copie ne contient aucun profil enregistré à sauvegarder. Pour reprendre vos essais, ouvrez l’assistant dans une nouvelle copie vierge, avant de lancer l’application.",
    "backup_destination_not_empty": "Cette copie contient déjà des données. Elles restent intactes. Ouvrez une nouvelle copie vierge pour reprendre une sauvegarde.",
    "backup_confirmation_unavailable": "Cette confirmation de restauration n’est plus valable (déjà utilisée, expirée ou remplacée). Aucune donnée n’a été modifiée par cette tentative. Si les données ont déjà été reprises, ouvrez cette copie ; sinon, sélectionnez à nouveau la sauvegarde dans une copie vierge.",
    "backup_invalid": "Cette sauvegarde est incomplète ou endommagée. Aucune donnée n’a été reprise.",
    "backup_incompatible": "Cette sauvegarde ne peut pas être validée par cette version. Conservez l’ancienne copie ; aucune donnée n’a été reprise.",
    "backup_unsupported_file": "Ce dossier contient des fichiers non pris en charge. Aucune sauvegarde partielle n’a été créée.",
    "backup_changed": "Les données ont changé pendant la lecture. Fermez les autres outils NightMerit, puis réessayez.",
    "backup_unsafe_path": "Le dossier contient un lien ou un fichier non pris en charge. Aucune donnée n’a été modifiée.",
    "backup_too_large": "La sauvegarde dépasse les limites de cette bêta. Vos données sont conservées dans l’ancienne copie.",
}


def create_transfer_app(directory=None, *, origin="http://127.0.0.1:8000",
                        exporter=create_backup, inspector=inspect_backup_for_review, restorer=restore_empty,
                        open_application=None, demo=False):
    from astropilot.launcher_context import LaunchSession, DIAGNOSTIC_ROUTES, blocked_response
    from astropilot.app import canonical_version
    initial_version = canonical_version()
    launch_session = LaunchSession.from_environment()
    from astropilot.copy_identity import capture_copy_identity, identity_script
    root = Path(directory) if directory is not None else get_user_data_dir()
    from astropilot.app import build_identifier
    copy_identity = capture_copy_identity(
        launch_session, demonstration=demo, build=build_identifier(),
        data_directory=os.path.abspath(root),
    )
    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
    token = secrets.token_urlsafe(32)
    pending = None
    operations = asyncio.Lock()
    opening = False
    activity = {'last_export': None, 'last_check': None}
    from astropilot.backup_check_receipt import read_status as last_backup_status, remember as remember_backup

    async def read_archive(request):
        raw = bytearray()
        async for chunk in request.stream():
            raw.extend(chunk)
            if len(raw) > MAX_ARCHIVE:
                raise BackupError('backup_too_large')
        return bytes(raw)

    def selected_name(request):
        raw = request.headers.get('X-NightMerit-File-Name', '')
        if len(raw) > 2048:
            return 'Fichier sélectionné'
        name = unquote(raw).replace('\\', '/').split('/')[-1]
        if not name or len(name) > 255 or any(ord(c) < 32 for c in name):
            return 'Fichier sélectionné'
        return name


    @app.middleware("http")
    async def local_requests(request, call_next):
        if request.headers.get("host") != urlsplit(origin).netloc:
            return Response(status_code=403)
        if request.method != "GET" and (request.headers.get("X-NightMerit-Transfer") != token
                or request.headers.get("origin", origin) != origin):
            return Response(status_code=403)
        if (launch_session and request.url.path not in DIAGNOSTIC_ROUTES
                and launch_session.location_status() != 'available'):
            return blocked_response(request)
        response = await call_next(request)
        response.headers["Cache-Control"] = "no-store"
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "no-referrer"
        response.headers["Content-Security-Policy"] = "default-src 'none'; script-src 'self' 'nonce-" + token + "'; style-src 'self' 'unsafe-inline'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"
        return response

    @app.exception_handler(BackupError)
    async def backup_error(_request, error):
        code = str(error)
        return JSONResponse({"message": MESSAGES.get(code, MESSAGES["backup_invalid"])}, status_code=409)

    @app.exception_handler(OSError)
    async def io_error(_request, _error):
        return JSONResponse({"message": "La lecture ou l’enregistrement n’a pas abouti. Conservez l’ancienne copie et vérifiez les données avant de réessayer."}, status_code=503)

    @app.get('/ui/copy-identity.js')
    def copy_identity_script():
        return Response(identity_script(copy_identity), media_type='application/javascript')

    @app.get("/")
    def page():
        source = (Path(__file__).with_name("web") / "profile-transfer.html").read_text(encoding="utf-8")
        return HTMLResponse(source.replace("__TRANSFER_TOKEN__", token))

    @app.get("/v1/runtime-identity")
    def identity():
        from astropilot.app import runtime_identity_payload
        return runtime_identity_payload(version=initial_version)

    @app.get("/v1/launcher-context")
    def launcher_context():
        return JSONResponse(launch_session.payload('assistant') if launch_session
                            else {'status': 'unmanaged'}, headers={'Cache-Control': 'no-store'})

    @app.get("/transfer/status")
    def status():
        # No profile initialization, cursor key creation or fallback to another copy.
        state = profile_state(root)
        return {"state": state, "has_data": state in {"profile", "unrecognized"},
                "can_export": state == "profile", "can_restore": state == "empty",
                "can_open": open_application is not None and state == "profile",
                "open_supported": open_application is not None,
                "can_continue": demo and state == "demo_started" and open_application is not None,
                "demo": demo,
                "platform": "windows" if os.name == "nt" else "other",
                "backup_activity": activity, "last_verified_backup": last_backup_status(root)}

    @app.post("/transfer/export")
    async def export():
        nonlocal activity
        async with operations:
            raw, _summary = await asyncio.to_thread(exporter, root)
            now = datetime.now(timezone.utc)
            name = "NightMerit-sauvegarde-" + now.strftime("%Y%m%d-%H%M%S") + ".zip"
            activity = {'last_export': {'filename': name, 'requested_at_utc': now.isoformat(),
                        'sha256': hashlib.sha256(raw).hexdigest(), 'bytes': len(raw)}, 'last_check': None}
            return Response(raw, media_type="application/zip", headers={
                "Content-Disposition": 'attachment; filename="' + name + '"',
                'X-NightMerit-Export-Requested-At': now.isoformat()})

    @app.post('/transfer/check')
    async def check(request: Request):
        nonlocal activity
        async with operations:
            activity = {**activity, 'last_check': None}
            raw = await read_archive(request)
            _files, summary = await asyncio.to_thread(inspector, raw)
            digest = hashlib.sha256(raw).hexdigest()
            receipt = activity['last_export']
            result = {'verified': True, 'filename': selected_name(request), 'summary': summary,
                      'checked_at_utc': datetime.now(timezone.utc).isoformat(),
                      'matches_last_export': (digest == receipt['sha256'] and len(raw) == receipt['bytes']) if receipt else None}
            try:
                result['history_saved'] = await asyncio.to_thread(remember_backup, root, _files, result, digest)
            except (OSError, ValueError, TypeError, BackupError):
                result['history_saved'] = False
            activity = {**activity, 'last_check': result}
            return result

    @app.post("/transfer/preview")
    async def preview(request: Request):
        nonlocal pending
        async with operations:
            pending = None
            raw = await read_archive(request)
            files, summary = await asyncio.to_thread(inspector, raw)
            nonce = secrets.token_urlsafe(32)
            pending = (nonce, time.monotonic(), files)
            return {"summary": summary, "confirmation": nonce,
                    'filename': selected_name(request),
                    'checked_at_utc': datetime.now(timezone.utc).isoformat()}

    @app.post("/transfer/restore")
    async def restore(request: Request):
        nonlocal pending
        async with operations:
            # Confirmation is small and separate from the archive upload.
            raw = bytearray()
            async for chunk in request.stream():
                raw.extend(chunk)
                if len(raw) > 4096:
                    raise BackupError("backup_invalid")
            try:
                import json
                choice = json.loads(raw)
            except (ValueError, UnicodeError):
                raise BackupError("backup_invalid") from None
            if (not isinstance(choice, dict) or choice.get("confirm") is not True or pending is None
                    or choice.get("confirmation") != pending[0] or time.monotonic() - pending[1] > 600):
                raise BackupError("backup_confirmation_unavailable")
            files = pending[2]
            pending = None
            summary = await asyncio.to_thread(restorer, root, files)
            return {"restored": True, "summary": summary}

    @app.post("/transfer/open")
    async def open_restored_copy():
        nonlocal opening
        async with operations:
            if open_application is None or profile_state(root) not in ({"profile", "demo_started"} if demo else {"profile"}):
                return JSONResponse({"message": "Reprenez d’abord vos données dans cette copie avant de l’ouvrir."}, status_code=409)
            from astropilot.app import runtime_identity_payload
            payload = {"opening": True, "data_directory": os.path.abspath(root),
                       "runtime": runtime_identity_payload()}
            if opening:
                return JSONResponse(payload, status_code=202)
            opening = True
            # Send the acknowledgement before stopping this HTTP server.
            # No executable, profile path or URL is accepted from the request.
            return JSONResponse(payload, status_code=202,
                                background=BackgroundTask(open_application))

    return app


def reserve_listener(port=8000):
    """Reserve loopback without taking over a live listener.

    On POSIX, allow a stopped assistant's TIME_WAIT connections so the next
    copy can open immediately. Do not enable Windows address sharing: the
    private Windows flow closes Sandbox between copies instead.
    """
    listener = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    try:
        if os.name != "nt":
            listener.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        listener.bind(("127.0.0.1", port))
        listener.listen(128)
        return listener
    except BaseException:
        listener.close()
        raise


def main(*, port=8000, open_browser=True, demo=False, isolated_candidate=False,
         reserved_socket=None, application_runner=None):
    import uvicorn
    from astropilot.file_lock import exclusive_file_lock
    # Reserve before opening a browser. Never hand off to or stop another copy.
    isolated_port_allowed = (isolated_candidate is True and type(port) is int
                             and 20000 <= port <= 65535)
    if port not in {8000, 18831, 18841, 18871} and not isolated_port_allowed:
        raise ValueError("Unsupported transfer port")
    if demo and port not in {18831, 18841} and not isolated_port_allowed:
        raise ValueError("Demo transfer requires an isolated demo port")
    origin = f"http://127.0.0.1:{port}"
    listener = reserved_socket if reserved_socket is not None else (reserve_listener() if port == 8000 else reserve_listener(port=port))
    if reserved_socket is not None and listener.getsockname() != ('127.0.0.1', port):
        raise ValueError('Reserved listener identity mismatch')
    launch_requested = threading.Event()
    try:
        def open_application():
            launch_requested.set()
            server.should_exit = True

        app = create_transfer_app(origin=origin, open_application=open_application, demo=demo)
        server = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=port,
                                              log_config=None, access_log=False))
        finished = threading.Event()
        def open_when_ready():
            while not finished.wait(.1):
                if server.started:
                    webbrowser.open(origin)
                    return
        worker = threading.Thread(target=open_when_ready, daemon=True)
        if open_browser:
            worker.start()
        try:
            with exclusive_file_lock(get_user_data_dir().parent / ".nightmerit-profile-transfer.lock"):
                from astropilot.profile_backup import cleanup_interrupted_restores
                cleanup_interrupted_restores(get_user_data_dir())
                server.run(sockets=[listener])
        finally:
            finished.set()
            if open_browser:
                worker.join(timeout=2)
    finally:
        listener.close()
    if launch_requested.is_set():
        if application_runner is not None:
            application_runner()
            return
        # Keep the same process, executable and data environment, after both
        # the assistant listener and its exclusive profile lock are released.
        if demo:
            from astropilot.demo_mode import main as demo_main
            demo_main(port=port, open_browser=open_browser, isolated_candidate=isolated_candidate)
        elif port in {18831, 18841, 18871} or isolated_port_allowed:
            from astropilot.app import app
            uvicorn.run(app, host="127.0.0.1", port=port)
        else:
            from astropilot.launcher import main as launch_main
            launch_main()
