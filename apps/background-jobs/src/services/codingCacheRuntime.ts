export const CODING_CACHE_RUNTIME_SOURCE = String.raw`
import errno
import gzip
import http.client
import json
import os
import shutil
import signal
import stat
import sys
import tarfile
import time
import urllib.parse

CHUNK = 1024 * 1024
HEADROOM = 64 * 1024 * 1024

class Skip(Exception):
    def __init__(self, reason):
        self.reason = reason

class LimitedWriter:
    def __init__(self, target, limit):
        self.target, self.limit, self.count = target, limit, 0
    def write(self, data):
        self.count += len(data)
        if self.count > self.limit:
            raise Skip("size_limit")
        disk(self.target.fileno(), len(data))
        return self.target.write(data)
    def flush(self):
        self.target.flush()

class LimitedReader:
    def __init__(self, source, limit):
        self.source, self.limit, self.count = source, limit, 0
    def read(self, size=-1):
        data = self.source.read(min(CHUNK, self.limit - self.count + 1, size if size >= 0 else CHUNK))
        self.count += len(data)
        if self.count > self.limit:
            raise Skip("size_limit")
        return data

class SafeTarInfo(tarfile.TarInfo):
    def _extension(self, archive, process):
        pending = getattr(archive, "_cache_pending_metadata", 0) + self.size
        if self.size < 0 or pending > CHUNK:
            raise Skip("size_limit")
        archive._cache_pending_metadata = pending
        try:
            return process(archive)
        finally:
            archive._cache_pending_metadata -= self.size
    def _proc_pax(self, archive):
        if self.type == tarfile.XGLTYPE:
            accumulated = getattr(archive, "_cache_global_metadata", 0) + self.size
            if accumulated > CHUNK:
                raise Skip("size_limit")
            archive._cache_global_metadata = accumulated
        return self._extension(archive, super()._proc_pax)
    def _proc_gnulong(self, archive):
        return self._extension(archive, super()._proc_gnulong)
    def _proc_sparse(self, archive):
        raise ValueError()
    def _proc_gnusparse_00(self, *args):
        raise ValueError()
    def _proc_gnusparse_01(self, *args):
        raise ValueError()
    def _proc_gnusparse_10(self, *args):
        raise ValueError()

def disk(fd, required):
    available = os.fstatvfs(fd)
    if available.f_bavail * available.f_frsize < required + HEADROOM:
        raise Skip("insufficient_disk")

def parts(name):
    if not isinstance(name, str) or name.startswith("/") or "\\" in name:
        raise ValueError()
    result = [part for part in name.split("/") if part not in ("", ".")]
    if not result or any(part in ("..", ".git") for part in result):
        raise ValueError()
    return result

def allowed(name, paths):
    current = parts(name)
    if not any(current[:len(path)] == path for path in paths):
        raise ValueError()
    return current

def parent(root, components, create=False):
    fd = os.dup(root)
    try:
        for component in components[:-1]:
            if create:
                try:
                    os.mkdir(component, 0o755, dir_fd=fd)
                except FileExistsError:
                    pass
            following = os.open(component, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=fd)
            os.close(fd)
            fd = following
        return fd
    except BaseException:
        os.close(fd)
        raise

def source_entries(root, components):
    container = parent(root, components)
    try:
        info = os.stat(components[-1], dir_fd=container, follow_symlinks=False)
        if not (stat.S_ISDIR(info.st_mode) or stat.S_ISREG(info.st_mode)):
            raise ValueError()
        yield components, info
        if stat.S_ISDIR(info.st_mode):
            directory = os.open(components[-1], os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=container)
            try:
                with os.scandir(directory) as entries:
                    for entry in entries:
                        if entry.name == ".git":
                            raise ValueError()
                        yield from source_entries(root, components + [entry.name])
            finally:
                os.close(directory)
    finally:
        os.close(container)

def roots(manifest):
    paths = [parts(path) for path in manifest["paths"]]
    unique = []
    for path in sorted(paths, key=len):
        if not any(path[:len(existing)] == existing for existing in unique):
            unique.append(path)
    return unique

def prepare(manifest, root, paths):
    total = 0
    present = []
    for path in paths:
        try:
            for _, info in source_entries(root, path):
                total += info.st_size if stat.S_ISREG(info.st_mode) else 512
                if total > manifest["maxExpandedBytes"]:
                    raise Skip("size_limit")
            present.append(path)
        except FileNotFoundError:
            continue
    if not present:
        return {"state": "cold"}
    with open(manifest["archivePath"], "xb") as output:
        disk(output.fileno(), min(total + CHUNK, manifest["maxCompressedBytes"]))
        bounded = LimitedWriter(output, manifest["maxCompressedBytes"])
        with gzip.GzipFile(fileobj=bounded, mode="wb") as compressed:
            with tarfile.open(fileobj=compressed, mode="w|", format=tarfile.PAX_FORMAT) as archive:
                written = 0
                for path in present:
                    for components, info in source_entries(root, path):
                        member = tarfile.TarInfo("/".join(components))
                        member.mode, member.mtime = stat.S_IMODE(info.st_mode) & 0o777, int(info.st_mtime)
                        if stat.S_ISDIR(info.st_mode):
                            member.type = tarfile.DIRTYPE
                            archive.addfile(member)
                        else:
                            container = parent(root, components)
                            try:
                                source = os.open(components[-1], os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=container)
                                with os.fdopen(source, "rb") as contents:
                                    current = os.fstat(contents.fileno())
                                    if not stat.S_ISREG(current.st_mode):
                                        raise ValueError()
                                    member.size = current.st_size
                                    written += member.size
                                    if written > manifest["maxExpandedBytes"]:
                                        raise Skip("size_limit")
                                    archive.addfile(member, contents)
                            finally:
                                os.close(container)
                        archive.members.clear()
    return {"state": "prepared", "bytes": os.path.getsize(manifest["archivePath"])}

def connection(manifest, method, length=None):
    url = urllib.parse.urlsplit(manifest["url"])
    if url.scheme != "https" or not url.hostname or url.username or url.password or url.fragment:
        raise ValueError()
    client = http.client.HTTPSConnection(url.hostname, url.port, timeout=manifest["timeoutSeconds"])
    headers = dict(manifest.get("headers", {}))
    if length is not None:
        headers["Content-Length"] = str(length)
    client.putrequest(method, urllib.parse.urlunsplit(("", "", url.path or "/", url.query, "")))
    for key, value in headers.items():
        client.putheader(key, value)
    client.endheaders()
    return client

def validate_destination(root, components):
    try:
        container = parent(root, components)
    except FileNotFoundError:
        return
    try:
        try:
            info = os.stat(components[-1], dir_fd=container, follow_symlinks=False)
            if not (stat.S_ISDIR(info.st_mode) or stat.S_ISREG(info.st_mode)):
                raise ValueError()
        except FileNotFoundError:
            pass
    finally:
        os.close(container)

def archive_pass(manifest, root, paths, extract):
    total = 0
    with gzip.open(manifest["archivePath"], "rb") as compressed:
        bounded = LimitedReader(compressed, manifest["maxExpandedBytes"] + 256 * CHUNK)
        with tarfile.open(fileobj=bounded, mode="r|", tarinfo=SafeTarInfo) as archive:
            for member in archive:
                components = allowed(member.name, paths)
                if not (member.isdir() or member.isreg()) or member.sparse is not None:
                    raise ValueError()
                total += member.size
                if member.size < 0 or total > manifest["maxExpandedBytes"]:
                    raise Skip("size_limit")
                validate_destination(root, components)
                if extract:
                    container = parent(root, components, create=True)
                    try:
                        if member.isdir():
                            try:
                                os.mkdir(components[-1], member.mode & 0o777, dir_fd=container)
                            except FileExistsError:
                                check = os.open(components[-1], os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=container)
                                os.close(check)
                        else:
                            disk(container, member.size)
                            try:
                                os.unlink(components[-1], dir_fd=container)
                            except FileNotFoundError:
                                pass
                            output = os.open(components[-1], os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, member.mode & 0o777, dir_fd=container)
                            with os.fdopen(output, "wb") as target:
                                with archive.extractfile(member) as source:
                                    shutil.copyfileobj(source, LimitedWriter(target, member.size), CHUNK)
                    finally:
                        os.close(container)
                archive.members.clear()
        while bounded.read(CHUNK):
            pass
    return total

def restore(manifest, root, paths):
    expected = manifest.get("expectedBytes")
    if expected is not None and expected > manifest["maxCompressedBytes"]:
        raise Skip("size_limit")
    client = connection(manifest, "GET")
    try:
        response = client.getresponse()
        if response.status == 404:
            return {"state": "cold"}
        if response.status != 200:
            raise ValueError()
        declared = response.getheader("Content-Length")
        length = int(declared) if declared is not None else expected
        if length is not None and length > manifest["maxCompressedBytes"]:
            raise Skip("size_limit")
        with open(manifest["archivePath"], "xb") as target:
            disk(target.fileno(), length or 0)
            bounded = LimitedWriter(target, manifest["maxCompressedBytes"])
            while True:
                data = response.read(CHUNK)
                if not data:
                    break
                bounded.write(data)
            if length is not None and bounded.count != length:
                raise ValueError()
    finally:
        client.close()
    expanded = archive_pass(manifest, root, paths, False)
    disk(root, expanded)
    archive_pass(manifest, root, paths, True)
    return {"state": "restored", "bytes": os.path.getsize(manifest["archivePath"])}

def upload(manifest):
    size = os.path.getsize(manifest["archivePath"])
    if size > manifest["maxCompressedBytes"]:
        raise Skip("size_limit")
    offset = manifest.get("offset", 0)
    length = manifest.get("length", size)
    if offset < 0 or length < 0 or offset + length > size:
        raise ValueError()
    client = connection(manifest, "PUT", length)
    try:
        with open(manifest["archivePath"], "rb") as source:
            source.seek(offset)
            remaining = length
            while remaining:
                data = source.read(min(CHUNK, remaining))
                if not data:
                    raise ValueError()
                client.send(data)
                remaining -= len(data)
        response = client.getresponse()
        if response.status not in (200, 201, 204):
            raise ValueError()
        result = {"state": "uploaded", "bytes": length}
        etag = response.getheader("ETag")
        if etag is not None:
            if len(etag) > 256 or not etag.startswith('"') or not etag.endswith('"'):
                raise ValueError()
            result["etag"] = etag
        return result
    finally:
        client.close()

def deadline(_signal, _frame):
    raise Skip("time_budget")

def main():
    started = time.monotonic()
    manifest, result, root = {}, {"state": "warning"}, None
    try:
        with open(sys.argv[1]) as source:
            manifest = json.load(source)
        timeout = min(300, manifest["timeoutSeconds"])
        if timeout <= 0:
            raise Skip("time_budget")
        signal.signal(signal.SIGALRM, deadline)
        signal.setitimer(signal.ITIMER_REAL, timeout)
        if manifest["operation"] == "upload":
            result = upload(manifest)
        else:
            root = os.open(manifest["repositoryPath"], os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
            paths = roots(manifest)
            operation = {"prepare": prepare, "restore": restore}[manifest["operation"]]
            result = operation(manifest, root, paths)
    except Skip as failure:
        result = {"state": "skipped", "reason": failure.reason}
    except OSError as failure:
        result = {"state": "skipped", "reason": "insufficient_disk"} if failure.errno in (errno.ENOSPC, errno.EDQUOT) else {"state": "warning"}
    except Exception:
        result = {"state": "warning"}
    finally:
        signal.setitimer(signal.ITIMER_REAL, 0)
        if root is not None:
            os.close(root)
        if manifest.get("operation") == "restore" or (manifest.get("operation") == "prepare" and result["state"] != "prepared"):
            try:
                os.unlink(manifest["archivePath"])
            except (OSError, KeyError):
                pass
    result["elapsedMs"] = round((time.monotonic() - started) * 1000)
    print(json.dumps(result, separators=(",", ":")))

if __name__ == "__main__":
    main()
`;
