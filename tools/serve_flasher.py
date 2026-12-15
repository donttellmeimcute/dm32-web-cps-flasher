#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
"""Serve this checkout only on loopback. Web Serial requires a secure context."""
import argparse
import functools
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import os
from pathlib import Path
import subprocess
import webbrowser

ROOT = Path(__file__).resolve().parents[1]


class LocalSite(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, '.js':'text/javascript',
                      '.json':'application/json', '.webmanifest':'application/manifest+json'}

    def log_request(self, code='-', size='-'):
        if isinstance(code, int) and code >= 400:
            super().log_request(code, size)

    def list_directory(self, path):
        self.send_error(404)


def launch(url):
    if os.name == 'nt':
        for relative in ['Google/Chrome/Application/chrome.exe','Microsoft/Edge/Application/msedge.exe']:
            for env in ['PROGRAMFILES','PROGRAMFILES(X86)','LOCALAPPDATA']:
                if os.getenv(env):
                    browser = Path(os.environ[env])/relative
                    if browser.is_file():
                        subprocess.Popen([str(browser),url])
                        return
    webbrowser.open(url)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--no-browser',action='store_true')
    parser.add_argument('--port',type=int,default=0)
    args = parser.parse_args()
    handler = functools.partial(LocalSite,directory=str(ROOT))
    with ThreadingHTTPServer(('127.0.0.1',args.port),handler) as server:
        url = 'http://127.0.0.1:%d/flash/' % server.server_port
        print('Flasher local  '+url,flush=True)
        print('Mantén esta ventana abierta durante la instalación. Pulsa Ctrl+C para salir.',flush=True)
        if not args.no_browser:
            launch(url)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
