"""Simple static file server for Sa Ta Na Ma PWA."""
import http.server
import socketserver
import os

PORT = 8222
DIRECTORY = os.path.dirname(os.path.abspath(__file__))

class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=DIRECTORY, **kwargs)

with socketserver.TCPServer(("127.0.0.1", PORT), Handler) as httpd:
    print(f"Serving {DIRECTORY} on http://127.0.0.1:{PORT}")
    httpd.serve_forever()
