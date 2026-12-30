"""Share just PhoneTouch.html on a private network, never the project directory."""
import argparse
import base64
import io
import ipaddress
import json
import secrets
import socket
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent
PRIVATE = tuple(map(ipaddress.ip_network, ('10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16', '127.0.0.0/8')))


def address():
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sock:
        # Consult the routing table without sending data.
        sock.connect(('192.0.2.1', 80))
        return sock.getsockname()[0]


def with_qr(page, url):
    try:
        import qrcode
        import qrcode.image.svg
    except ImportError:
        return page
    f = io.BytesIO()
    svg = qrcode.make(url, image_factory=qrcode.image.svg.SvgPathFillImage)
    svg.save(f)
    args = dict(url=url, image='data:image/svg+xml;base64,' + base64.b64encode(f.getvalue()).decode('ascii'))
    return page.replace(b'const CONNECT=null;', b'const CONNECT=' + json.dumps(args).encode() + b';', 1)


class PageOnly(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path.split('?', 1)[0] != self.server.route:
            self.send_error(404)
            return
        self.send_response(200)
        self.send_header('Content-Type', 'text/html; charset=utf-8')
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('X-Frame-Options', 'DENY')
        self.send_header('Content-Length', str(len(self.server.body)))
        self.end_headers()
        self.wfile.write(self.server.body)

    def log_message(self, *args):
        pass


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--host', help='private IPv4 address of this computer')
    parser.add_argument('--port', type=int, default=0)
    parser.add_argument('--no-open', action='store_true')
    args = parser.parse_args()
    host = args.host or address()
    if not any(ipaddress.ip_address(host) in network for network in PRIVATE):
        parser.error('Choose a private LAN address with --host.')
    page = (ROOT / 'dist' / 'PhoneTouch.html').read_bytes()
    with ThreadingHTTPServer((host, args.port), PageOnly) as server:
        server.route = '/' + secrets.token_urlsafe(9) + '/PhoneTouch.html'
        url = f'http://{host}:{server.server_port}{server.route}'
        server.body = with_qr(page, url)
        print('PhoneTouch    ' + url, flush=True)
        print('Use Android Chrome on the same network. Ctrl+C to stop.', flush=True)
        if not args.no_open:
            webbrowser.open(url + '#phone')
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == '__main__':
    main()
