#!/usr/bin/env python3
"""Zero-dependency local HTTP server for the Magnum Saber 3D Showcase."""
import http.server
import os
import socketserver
import sys
import webbrowser

PORT = 4173
ROOT = os.path.dirname(os.path.abspath(__file__))

class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

class ReuseTCPServer(socketserver.TCPServer):
    allow_reuse_address = True

if __name__ == '__main__':
    os.chdir(ROOT)
    no_browser = '--no-browser' in sys.argv
    with ReuseTCPServer(('127.0.0.1', PORT), QuietHandler) as httpd:
        url = f'http://127.0.0.1:{PORT}/index.html'
        print(f'Magnum Saber 3D Showcase running at {url}', flush=True)
        print('Press Ctrl+C to stop.', flush=True)
        if not no_browser:
            try:
                webbrowser.open(url)
            except Exception:
                pass
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print('\nStopped.')
