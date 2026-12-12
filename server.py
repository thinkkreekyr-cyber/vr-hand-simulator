#!/usr/bin/env python3
"""Lightweight local HTTP server for VR Claw Lab (secure localhost context for Webcams + Switch Gamepad API)."""
import http.server
import socketserver
import sys
import os
import webbrowser

PORT = int(sys.argv[1]) if len(sys.argv) > 1 and sys.argv[1].isdigit() else 8080
ROOT = os.path.dirname(os.path.abspath(__file__))


class NoCacheHandler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        '.js': 'application/javascript',
        '.mjs': 'application/javascript',
        '.css': 'text/css',
        '.wasm': 'application/wasm',
    }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, no-cache, must-revalidate')
        super().end_headers()


class ReusableTCPServer(socketserver.TCPServer):
    allow_reuse_address = True


def main():
    port = PORT
    httpd = None
    for attempt in range(10):
        try:
            httpd = ReusableTCPServer(('127.0.0.1', port), NoCacheHandler)
            break
        except OSError:
            port += 1

    if httpd is None:
        print('Could not bind to a local port.', file=sys.stderr)
        sys.exit(1)

    url = f'http://localhost:{port}'
    print(f'VR Claw Lab running at {url}')
    print('Press Ctrl+C to stop.')
    if '--open' in sys.argv:
        webbrowser.open(url)
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print('\nShutting down VR Claw Lab server.')
        httpd.server_close()


if __name__ == '__main__':
    main()
