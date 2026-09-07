import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "@effect/vitest";
import { CODING_CACHE_RUNTIME_SOURCE } from "./codingCacheRuntime";

const directory = mkdtempSync(join(tmpdir(), "coding-cache-runtime-test-"));
const runtime = join(directory, "runtime.py");

const harness = `
import contextlib
import gzip
import importlib.util
import io
import json
import os
import pathlib
import sys
import tarfile
import tempfile

spec = importlib.util.spec_from_file_location("runtime", sys.argv[1])
runtime = importlib.util.module_from_spec(spec)
spec.loader.exec_module(runtime)
fixture = tempfile.TemporaryDirectory()
base = pathlib.Path(fixture.name)
repo = base / "repo"
repo.mkdir()
(repo / "cache").mkdir()
archive = base / "archive.tar.gz"
manifest = {"operation": "prepare", "repositoryPath": str(repo), "paths": ["cache"], "archivePath": str(archive), "maxCompressedBytes": 10 * 1024 ** 3, "maxExpandedBytes": 20 * 1024 ** 3, "timeoutSeconds": 10}

class Response:
    status = 200
    def __init__(self, data):
        self.source = io.BytesIO(data)
    def getheader(self, name):
        return None
    def read(self, size):
        assert size <= 1024 * 1024
        return self.source.read(size)

class Connection:
    def __init__(self, response):
        self.response = response
        self.sent = bytearray()
        self.largest = 0
    def getresponse(self):
        return self.response
    def send(self, data):
        self.largest = max(self.largest, len(data))
        self.sent.extend(data)
    def close(self):
        pass

def invoke():
    configuration = base / "manifest.json"
    configuration.write_text(json.dumps(manifest))
    runtime.sys.argv = [sys.argv[1], str(configuration)]
    output = io.StringIO()
    with contextlib.redirect_stdout(output):
        runtime.main()
    lines = output.getvalue().splitlines()
    assert len(lines) == 1
    return json.loads(lines[0])

def restore(data):
    archive.unlink(missing_ok=True)
    manifest["operation"] = "restore"
    manifest["url"] = "https://storage.invalid/private?signature=SECRET"
    connection = Connection(Response(data))
    runtime.connection = lambda *_args: connection
    return invoke()

def tar(members):
    output = io.BytesIO()
    with tarfile.open(fileobj=output, mode="w:gz", format=tarfile.PAX_FORMAT) as container:
        for name, kind, data in members:
            member = tarfile.TarInfo(name)
            member.type = kind
            if kind in (tarfile.SYMTYPE, tarfile.LNKTYPE):
                member.linkname = data
                container.addfile(member)
            else:
                member.size = len(data)
                container.addfile(member, io.BytesIO(data))
    return output.getvalue()
`;

const run = (scenario: string) =>
  JSON.parse(
    execFileSync("python3", ["-c", `${harness}\n${scenario}`, runtime], {
      encoding: "utf8",
      timeout: 15_000,
      maxBuffer: 1024 * 1024,
    }),
  );

beforeAll(() => writeFileSync(runtime, CODING_CACHE_RUNTIME_SOURCE));
afterAll(() => rmSync(directory, { recursive: true, force: true }));

describe("sandbox-local cache archive runtime", () => {
  it("restores a complete nested archive and preserves executable permission", () => {
    const result = run(`
(repo / "cache" / "nested").mkdir()
source = repo / "cache" / "nested" / "tool"
source.write_bytes(b"contents" * 10000)
source.chmod(0o755)
prepared = invoke()
data = archive.read_bytes()
source.unlink()
restored = restore(data)
print(json.dumps({"prepared": prepared, "restored": restored, "content": source.read_bytes() == b"contents" * 10000, "mode": source.stat().st_mode & 0o777, "clean": not archive.exists()}))
`);

    expect(result.prepared.state).toBe("prepared");
    expect(result.restored.state).toBe("restored");
    expect(result.content).toBe(true);
    expect(result.mode).toBe(0o755);
    expect(result.clean).toBe(true);
  });

  it.each([
    ["traversal", "../outside", "tarfile.REGTYPE", "b'payload'"],
    ["outside configured roots", "other/file", "tarfile.REGTYPE", "b'payload'"],
    ["git metadata", "cache/.git/config", "tarfile.REGTYPE", "b'payload'"],
    ["symlink", "cache/link", "tarfile.SYMTYPE", "'../outside'"],
    ["hardlink", "cache/link", "tarfile.LNKTYPE", "'cache/file'"],
    ["special file", "cache/pipe", "tarfile.FIFOTYPE", "b''"],
  ])("rejects %s before extracting any file", (_label, name, kind, payload) => {
    const result = run(`
data = tar([("cache/first", tarfile.REGTYPE, b"safe"), (${JSON.stringify(name)}, ${kind}, ${payload})])
result = restore(data)
print(json.dumps({"result": result, "untouched": not (repo / "cache" / "first").exists(), "clean": not archive.exists()}))
`);

    expect(result.result.state).toBe("warning");
    expect(result.untouched).toBe(true);
    expect(result.clean).toBe(true);
  });

  it("rejects existing destination symlinks without touching their target", () => {
    const result = run(`
external = base / "external"
external.mkdir()
(repo / "cache" / "linked").symlink_to(external, target_is_directory=True)
result = restore(tar([("cache/first", tarfile.REGTYPE, b"safe"), ("cache/linked/escaped", tarfile.REGTYPE, b"bad")]))
print(json.dumps({"result": result, "untouched": not (repo / "cache" / "first").exists(), "outside": list(external.iterdir()) == []}))
`);

    expect(result.result.state).toBe("warning");
    expect(result.untouched).toBe(true);
    expect(result.outside).toBe(true);
  });

  it("replaces existing hardlinked files without changing the other link", () => {
    const result = run(`
external = base / "external"
external.write_bytes(b"original")
os.link(external, repo / "cache" / "file")
result = restore(tar([("cache/file", tarfile.REGTYPE, b"replacement")]))
print(json.dumps({"result": result, "external": external.read_text(), "restored": (repo / "cache" / "file").read_text()}))
`);

    expect(result.result.state).toBe("restored");
    expect(result.external).toBe("original");
    expect(result.restored).toBe("replacement");
  });

  it("fully validates gzip integrity before extracting", () => {
    const result = run(`
data = tar([("cache/file", tarfile.REGTYPE, b"payload")])
result = restore(data[:-4] + b"BAD!")
print(json.dumps({"result": result, "untouched": not (repo / "cache" / "file").exists()}))
`);

    expect(result.result.state).toBe("warning");
    expect(result.untouched).toBe(true);
  });

  it.each(["maxCompressedBytes", "maxExpandedBytes"])(
    "bounds %s without relying on object metadata",
    (limit) => {
      const result = run(`
manifest[${JSON.stringify(limit)}] = 3
result = restore(tar([("cache/file", tarfile.REGTYPE, b"payload")]))
print(json.dumps({"result": result, "untouched": not (repo / "cache" / "file").exists(), "clean": not archive.exists()}))
`);

      expect(result.result).toMatchObject({ state: "skipped", reason: "size_limit" });
      expect(result.untouched).toBe(true);
      expect(result.clean).toBe(true);
    },
  );

  it("rejects oversized source data and removes failed preparation artifacts", () => {
    const result = run(`
(repo / "cache" / "file").write_bytes(b"payload")
manifest["maxExpandedBytes"] = 3
print(json.dumps({"result": invoke(), "clean": not archive.exists()}))
`);

    expect(result.result).toMatchObject({ state: "skipped", reason: "size_limit" });
    expect(result.clean).toBe(true);
  });

  it("reports insufficient disk headroom without extracting", () => {
    const result = run(`
class Full:
    f_bavail = 0
    f_frsize = 4096
runtime.os.fstatvfs = lambda _fd: Full()
print(json.dumps(restore(tar([("cache/file", tarfile.REGTYPE, b"payload")]))))
`);

    expect(result).toMatchObject({ state: "skipped", reason: "insufficient_disk" });
  });

  it("preserves disk headroom when another operation consumes space during extraction", () => {
    const result = run(`
destination = repo / "cache" / "large-file"
original_statvfs = runtime.os.fstatvfs
observed = {"pressure": False}
class Pressure:
    f_bavail = runtime.HEADROOM // 4096
    f_frsize = 4096

def concurrent_disk_pressure(fd):
    if destination.exists() and os.fstat(fd).st_ino == destination.stat().st_ino and destination.stat().st_size >= runtime.CHUNK:
        observed["pressure"] = True
        return Pressure()
    return original_statvfs(fd)

runtime.os.fstatvfs = concurrent_disk_pressure
payload = b"x" * (runtime.CHUNK * 3)
result = restore(tar([("cache/large-file", tarfile.REGTYPE, payload)]))
print(json.dumps({"result": result, "pressure": observed["pressure"], "written": destination.stat().st_size, "clean": not archive.exists()}))
`);

    expect(result.result).toMatchObject({ state: "skipped", reason: "insufficient_disk" });
    expect(result.pressure).toBe(true);
    expect(result.written).toBe(1024 * 1024);
    expect(result.clean).toBe(true);
  });

  it("streams precisely the selected multipart range in bounded chunks", () => {
    const result = run(`
data = os.urandom(3 * 1024 * 1024 + 9)
archive.write_bytes(data)
manifest.update({"operation": "upload", "offset": 7, "length": 2 * 1024 * 1024 + 1})
connection = Connection(Response(b""))
connection.response.getheader = lambda name: '"part-etag"' if name == "ETag" else None
runtime.connection = lambda *_args: connection
result = invoke()
print(json.dumps({"result": result, "correct": connection.sent == data[7:7 + manifest["length"]], "largest": connection.largest, "retained": archive.exists()}))
`);

    expect(result.result).toMatchObject({
      state: "uploaded",
      bytes: 2 * 1024 * 1024 + 1,
      etag: '"part-etag"',
    });
    expect(result.correct).toBe(true);
    expect(result.largest).toBe(1024 * 1024);
    expect(result.retained).toBe(true);
  });

  it("bounds operation time and never prints signed URLs on failure", () => {
    const result = run(`
manifest["timeoutSeconds"] = 0.01
runtime.prepare = lambda *_args: runtime.time.sleep(1)
print(json.dumps(invoke()))
`);

    expect(result).toMatchObject({ state: "skipped", reason: "time_budget" });
    expect(JSON.stringify(result)).not.toContain("SECRET");
  });

  it("treats missing objects as cold and HTTP failures as sanitized warnings", () => {
    const result = run(`
manifest.update({"operation": "restore", "url": "https://storage.invalid/private?signature=SECRET"})
response = Response(b"SECRET")
connection = Connection(response)
runtime.connection = lambda *_args: connection
response.status = 404
cold = invoke()
response.status = 403
print(json.dumps({"cold": cold, "denied": invoke()}))
`);

    expect(result.cold.state).toBe("cold");
    expect(result.denied.state).toBe("warning");
    expect(JSON.stringify(result)).not.toContain("SECRET");
  });
  it("downloads and uploads directly over verified HTTPS with exact content length", () => {
    const result = run(`
import http.server
import ssl
import subprocess
import threading

certificate = base / "certificate.pem"
key = base / "key.pem"
subprocess.run(["openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", str(key), "-out", str(certificate), "-days", "1", "-subj", "/CN=localhost"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)
payload = tar([("cache/file", tarfile.REGTYPE, b"actual HTTPS payload")])
received = {}
class Handler(http.server.BaseHTTPRequestHandler):
    def log_message(self, *_args):
        pass
    def do_GET(self):
        self.send_response(200)
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)
    def do_PUT(self):
        received["length"] = int(self.headers["Content-Length"])
        received["body"] = self.rfile.read(received["length"])
        self.send_response(200)
        self.send_header("ETag", '"verified-etag"')
        self.end_headers()

server = http.server.ThreadingHTTPServer(("localhost", 0), Handler)
context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
context.load_cert_chain(certificate, key)
server.socket = context.wrap_socket(server.socket, server_side=True)
ssl._create_default_https_context = lambda: ssl.create_default_context(cafile=str(certificate))
thread = threading.Thread(target=server.serve_forever, daemon=True)
thread.start()
try:
    manifest.update({"operation": "restore", "url": "https://localhost:%s/cache?signature=SECRET" % server.server_port})
    restored = invoke()
    archive.write_bytes(payload)
    manifest["operation"] = "upload"
    uploaded = invoke()
    print(json.dumps({"restored": restored, "uploaded": uploaded, "content": (repo / "cache" / "file").read_text(), "uploadedContent": received["body"] == payload, "length": received["length"] == len(payload)}))
finally:
    server.shutdown()
    server.server_close()
    thread.join()
`);

    expect(result.restored.state).toBe("restored");
    expect(result.uploaded).toMatchObject({ state: "uploaded", etag: '"verified-etag"' });
    expect(result.content).toBe("actual HTTPS payload");
    expect(result.uploadedContent).toBe(true);
    expect(result.length).toBe(true);
  });
  it("bounds cumulative global PAX metadata even when it compresses to a tiny object", () => {
    const result = run(`
segments = []
for index in range(32):
    segments.append(tarfile.TarInfo.create_pax_global_header({"untrusted.key." + str(index): "x" * 65536}))
    member = tarfile.TarInfo("cache/file-" + str(index))
    segments.append(member.tobuf(format=tarfile.USTAR_FORMAT))
data = gzip.compress(b"".join(segments) + bytes(1024))
result = restore(data)
print(json.dumps({"result": result, "compressed": len(data), "untouched": list((repo / "cache").iterdir()) == [], "clean": not archive.exists()}))
`);

    expect(result.result).toMatchObject({ state: "skipped", reason: "size_limit" });
    expect(result.compressed).toBeLessThan(10_000);
    expect(result.untouched).toBe(true);
    expect(result.clean).toBe(true);
  });

  it("accepts ordinary bounded global PAX metadata", () => {
    const result = run(`
header = tarfile.TarInfo.create_pax_global_header({"comment": "ordinary archive metadata"})
member = tarfile.TarInfo("cache/file")
member.size = 7
data = gzip.compress(header + member.tobuf() + b"payload" + bytes(505) + bytes(1024))
print(json.dumps({"result": restore(data), "content": (repo / "cache" / "file").read_text()}))
`);

    expect(result.result.state).toBe("restored");
    expect(result.content).toBe("payload");
  });
});
