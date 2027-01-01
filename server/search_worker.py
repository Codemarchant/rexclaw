# Copyright 2026 Codemarchant
"""One web search or one page read, in a process of its own (search_tools.py
starts it and kills it when it takes too long).

Reads one JSON request from stdin, {"query", "limit"} or {"url"}, and writes
one JSON answer to stdout: {"results": [...]}, {"url", "text"} or {"error"}.
"""
import os
import sys

# Run by path, so Python put server/ itself first on the import path, where
# this app's own modules could stand in for a library's.
sys.path[:] = [p for p in sys.path if os.path.abspath(p or '.') != os.path.dirname(os.path.abspath(__file__))]

import ipaddress  # noqa: E402
import json  # noqa: E402
import select  # noqa: E402
import socket  # noqa: E402
import socketserver  # noqa: E402
import struct  # noqa: E402
import threading  # noqa: E402
import time  # noqa: E402
from urllib.parse import urljoin, urlsplit  # noqa: E402
from urllib.request import getproxies  # noqa: E402

# A search engine turns a search away now and then, each at its own moment:
# one of 9 searches came back empty from all of DDGS's defaults at once. With
# these tries, (engines, seconds to wait first), 10 of 10 answered, 5 of them
# on the second try, in 0.7-3 s (2027-01-01).
TRIES = (('duckduckgo,yahoo,startpage', 0), ('auto', 0.8), ('duckduckgo,yahoo,startpage', 1.5))
SEARCH_TIMEOUT = 5   # seconds, per request
PAGE_TIMEOUT = 10
MAX_REDIRECTS = 5
# What a page may be to be read as text.
TEXT_TYPES = ('text/', 'application/json', 'application/xml', 'application/xhtml+xml')


def search(query, limit):
    from ddgs import DDGS
    from ddgs.exceptions import DDGSException
    for n, (engines, wait) in enumerate(TRIES, start=1):
        time.sleep(wait)
        try:
            found = DDGS(timeout=SEARCH_TIMEOUT).text(query, max_results=limit, backend=engines)
            break
        except DDGSException:
            if n == len(TRIES):
                raise
    return {'results': [{'title': r.get('title') or '', 'url': r.get('href') or '',
                         'description': r.get('body') or ''} for r in found]}


def public_addresses(host, port):
    """Where `host` is, as socket addresses. Refuses anything but the public
    internet: a page or a search result must not be able to point the
    companion at this computer or the home network."""
    found = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
    for info in found:
        address = ipaddress.ip_address(info[4][0].split('%')[0])
        address = getattr(address, 'ipv4_mapped', None) or address
        if not address.is_global or address.is_multicast:
            raise ValueError('That address is on this computer or a private network, not the public web.')
    return [info[4] for info in found]


class _Guard(socketserver.StreamRequestHandler):
    """A SOCKS5 proxy for this process alone: the HTTP library leaves looking
    up the name to it, and it connects to the very address it checked. Checked
    and then looked up again by the library, a name could answer with a
    public address first and the router's second (DNS rebinding)."""
    refused = None   # why the last connection was turned down

    def handle(self):
        self.rfile.read(self.rfile.read(2)[1])          # the ways to sign in it offers
        self.wfile.write(b'\x05\x00')                   # none needed
        kind = self.rfile.read(4)[3]
        if kind == 3:
            host = self.rfile.read(self.rfile.read(1)[0]).decode()
        else:
            host = str(ipaddress.ip_address(self.rfile.read(4 if kind == 1 else 16)))
        port = struct.unpack('>H', self.rfile.read(2))[0]
        try:
            site = self._connect(host, port)
        except (ValueError, OSError) as e:
            _Guard.refused = e
            self.wfile.write(b'\x05\x02\x00\x01' + bytes(6))
            return
        with site:
            self.wfile.write(b'\x05\x00\x00\x01' + bytes(6))
            ends = {self.connection: site, site: self.connection}
            while True:
                for end in select.select(list(ends), [], [])[0]:
                    data = end.recv(65536)
                    if not data:
                        return
                    ends[end].sendall(data)

    @staticmethod
    def _connect(host, port):
        failed = None
        for address in public_addresses(host, port):
            try:
                return socket.create_connection(address[:2], timeout=PAGE_TIMEOUT)
            except OSError as e:
                failed = e
        raise failed or OSError('No address found.')


def read_page(url):
    import primp
    options = {}
    # Behind a proxy of the user's, that proxy looks the name up and connects.
    behind_proxy = bool(getproxies().keys() & {'http', 'https', 'all'})
    if not behind_proxy:
        guard = socketserver.ThreadingTCPServer(('127.0.0.1', 0), _Guard)
        guard.daemon_threads = True
        threading.Thread(target=guard.serve_forever, daemon=True).start()
        options['proxy'] = f'socks5h://127.0.0.1:{guard.server_address[1]}'
    client = primp.Client(impersonate='random', impersonate_os='random', timeout=PAGE_TIMEOUT,
                          follow_redirects=False, **options)
    for _ in range(MAX_REDIRECTS + 1):
        parts = urlsplit(url)
        if parts.scheme not in ('http', 'https') or not parts.hostname:
            raise ValueError('Only http and https addresses can be read.')
        if behind_proxy:
            public_addresses(parts.hostname, parts.port or (443 if parts.scheme == 'https' else 80))
        _Guard.refused = None
        try:
            resp = client.get(url)
        except primp.PrimpError as e:
            raise _Guard.refused or e
        target = resp.headers.get('location') if resp.status_code in (301, 302, 303, 307, 308) else None
        if not target:
            break
        url = urljoin(url, target)
    else:
        raise ValueError('The page redirects too many times.')
    if resp.status_code != 200:
        raise ValueError(f'The site answered HTTP {resp.status_code}.')
    kind = (resp.headers.get('content-type') or 'text/html').split(';')[0].strip().lower()
    if not kind.startswith(TEXT_TYPES):
        raise ValueError(f'Not a web page but a file ({kind}), which this tool can\'t read.')
    text = resp.text_plain if 'html' in kind else resp.text
    return {'url': url, 'text': text}


def main():
    request = json.loads(sys.stdin.buffer.read())
    try:
        answer = read_page(request['url']) if 'url' in request else search(request['query'], request['limit'])
    except Exception as e:   # every failure goes back to the companion as an answer
        answer = {'error': str(e) or type(e).__name__}
    sys.stdout.buffer.write(json.dumps(answer).encode())


if __name__ == '__main__':
    main()
