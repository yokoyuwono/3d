#!/usr/bin/env python3
"""Serve Image Tools locally: python3 imagetools/serve.py  ->  http://localhost:8765

Sends the cross-origin isolation headers, so the CPU fallback can use every
core (WebGPU works without them). Any static host works too; it then runs the
CPU path on one thread.
"""
import http.server
import os
import sys

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8765


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map,
                      '.js': 'text/javascript', '.mjs': 'text/javascript', '.onnx': 'application/octet-stream'}

    def end_headers(self):
        self.send_header('Cross-Origin-Opener-Policy', 'same-origin')
        self.send_header('Cross-Origin-Embedder-Policy', 'credentialless')
        self.send_header('Cache-Control', 'no-cache')
        super().end_headers()


os.chdir(os.path.dirname(os.path.abspath(__file__)))
print(f'Image Tools: http://localhost:{PORT}/')
http.server.ThreadingHTTPServer(('127.0.0.1', PORT), Handler).serve_forever()
