"""Run using RVC's Python environment and checkout as the working directory."""
import io
import json
import os
import sys
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.parse import unquote

for key, path in {"weight_root": "assets/weights", "index_root": "logs",
                  "outside_index_root": "assets/indices", "rmvpe_root": "assets/rmvpe"}.items():
    os.environ.setdefault(key, path)

sys.path.insert(0, str(Path.cwd()))

from scipy.io.wavfile import write
from configs.config import Config
from infer.vc.modules import VC

engine = VC(Config())

def models():
    return sorted(path.name for path in Path(os.environ["weight_root"]).glob("*.pth") if path.is_file())

class Handler(BaseHTTPRequestHandler):
    def respond(self, status, value, mime="application/json"):
        data = json.dumps(value).encode() if mime == "application/json" else value
        self.send_response(status)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.path == "/models":
            self.respond(200, models())
        else:
            self.respond(404, {})

    def do_POST(self):
        if self.path != "/convert":
            self.respond(404, {})
            return
        model = unquote(self.headers.get("X-RVC-Model", ""))
        length = self.headers.get("Content-Length", "")
        if model not in models() or not length.isdecimal() or int(length) <= 0:
            self.respond(400, {"error": "Invalid audio or model"})
            return
        try:
            with TemporaryDirectory() as directory:
                source = Path(directory) / "input"
                with source.open("wb") as destination:
                    remaining = int(length)
                    while remaining:
                        chunk = self.rfile.read(min(remaining, 65536))
                        if not chunk:
                            raise ValueError("Incomplete audio upload")
                        destination.write(chunk)
                        remaining -= len(chunk)
                engine.get_vc(model)
                _, audio = engine.vc_single(0, str(source), 0, "rmvpe", "", 0, 0, 1, 0.33)
                if audio is None or audio[1] is None:
                    raise ValueError("RVC returned no audio")
            output = io.BytesIO()
            write(output, audio[0], audio[1])
            self.respond(200, output.getvalue(), "audio/wav")
        except Exception as error:
            self.log_error("%s", error)
            self.respond(422, {"error": "Audio conversion failed"})

if __name__ == "__main__":
    HTTPServer(("127.0.0.1", 7866), Handler).serve_forever()
