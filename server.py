"""Serve only the static experiment on this Mac. No camera data is sent here."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from functools import partial
import sys
import subprocess

HOST = '127.0.0.1'
PORT = 8764
URL = f'http://{HOST}:{PORT}/'

class Local(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Content-Security-Policy', "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; media-src 'self' blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
        self.send_header('Permissions-Policy','camera=(self), microphone=(), geolocation=()')
        self.send_header('Cross-Origin-Resource-Policy','same-origin')
        self.send_header('Referrer-Policy','no-referrer')
        super().end_headers()

    def do_GET(self):
        if self.headers.get('Host') != f'{HOST}:{PORT}':
            return self.send_error(403)
        # Only the original six-clip experiment needs the generated study library.
        if self.path in ('/', '/index.html') and not (Path(self.directory)/'library.js').is_file():
            self.send_response(302)
            self.send_header('Location', '/?v5')
            self.end_headers()
            return
        return super().do_GET()

    def list_directory(self, path):
        self.send_error(404)

    def log_request(self,code='-',size='-'):
        if str(code).startswith(('4','5')):
            super().log_request(code,size)

    def copyfile(self,source,outputfile):
        try:
            super().copyfile(source,outputfile)
        except (ConnectionResetError,BrokenPipeError):
            # Chrome cancels speculative video requests when the page changes.
            return

if __name__ == '__main__':
    handler = partial(Local,directory=str(Path(__file__).resolve().parent/'web'))
    with ThreadingHTTPServer((HOST,PORT),handler) as server:
        print(f'Ichnos is running at {URL}  Press Control+C to stop.',flush=True)
        if '--open' in sys.argv:
            subprocess.run(['open','-a','Google Chrome',URL+'?v5'], check=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            print('Ichnos stopped.')
