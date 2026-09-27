#!/usr/bin/env bash
set -euo pipefail

MANIFEST_PATH=/etc/reintersect/image.json
WORKSPACE_DIR=/reintersect/sandbox
STATE_DIR="$WORKSPACE_DIR/.reintersect"
ATTACHMENT_DIR="$WORKSPACE_DIR/.reintersect-attachments"
ATTACHMENT_MOUNT_DIR=/mnt/reintersect-attachments
RUNTIME_DIR=/opt/reintersect/runtime
BROWSER_CHECK_SCRIPT=/tmp/reintersect-verify-browser.mjs
PILLOW_SCREENSHOT=/tmp/reintersect-verify-pillow.png

json_mode=0
soft_mdns=0
no_network=0
failures=0

for argument in "$@"; do
  case "$argument" in
    --json) json_mode=1 ;;
    --soft-mdns) soft_mdns=1 ;;
    --no-network) no_network=1 ;;
    *)
      printf 'verify: unknown flag %s\n' "$argument" >&2
      exit 2
      ;;
  esac
done

log() {
  if [ "$json_mode" -eq 1 ]; then
    printf '%s\n' "$1" >&2
  else
    printf '%s\n' "$1"
  fi
}

record() {
  if [ "$2" -eq 0 ]; then
    log "ok $1"
  else
    log "FAIL $1"
    failures=$((failures + 1))
  fi
}

check() {
  name="$1"
  shift
  if "$@" >/dev/null 2>&1; then record "$name" 0; else record "$name" 1; fi
}

detect_version() {
  "$@" 2>&1 | grep -oE '[0-9]+(\.[0-9]+)+' | head -n1
}

imagemagick_version_output() {
  if command -v magick >/dev/null 2>&1; then magick --version; else convert --version; fi
}

pillow_version_output() {
  python3 -c 'import PIL; print(PIL.__version__)'
}

libreoffice_version_output() {
  soffice -env:UserInstallation=file:///tmp/reintersect-verify-libreoffice --headless --version 2>/dev/null
}

tool_matches() {
  key="$1"
  shift
  expected="$(jq -r --arg key "$key" '.tools[$key]' "$MANIFEST_PATH")"
  expected="${expected%.x}"
  detected="$(detect_version "$@")"
  if [ -z "$detected" ]; then return 1; fi
  if [ "$detected" = "$expected" ]; then return 0; fi
  case "$detected" in "$expected".*) return 0 ;; esac
  return 1
}

no_vercel_references() {
  hits="$(grep -rI /vercel /etc/environment /etc/profile.d /reintersect/.local/bin 2>/dev/null || true)"
  [ -z "$hits" ]
}

state_directory_writable() {
  probe="$STATE_DIR/.verify-write"
  printf 'probe\n' >"$probe"
  rm -f "$probe"
}

state_directories_baked() {
  for directory in "$STATE_DIR" "$STATE_DIR/commands" "$STATE_DIR/toolchains" \
    "$WORKSPACE_DIR/repositories"; do
    [ "$(stat -c '%F %U' "$directory" 2>/dev/null)" = "directory reintersect" ] || return 1
  done
}

attachment_directory_baked() {
  [ "$(stat -c '%F %a %U' "$ATTACHMENT_DIR" 2>/dev/null)" = "directory 700 reintersect" ]
}

attachment_mount_directory_baked() {
  [ "$(stat -c '%F %a %U' "$ATTACHMENT_MOUNT_DIR" 2>/dev/null)" = "directory 755 root" ]
}

attachment_config_baked() {
  printf '%s\n' \
    '[profile reintersect-attachments]' \
    "credential_process = /bin/cat $ATTACHMENT_DIR/credentials.json" \
    'region = auto' | cmp -s - "$ATTACHMENT_DIR/config"
}

runtime_scripts_parse() {
  node --check "$RUNTIME_DIR/command-runner.mjs" &&
    node --check "$RUNTIME_DIR/command-input.mjs" &&
    node --check "$RUNTIME_DIR/browser-protocol.mjs" &&
    node --check "$RUNTIME_DIR/browser-client.mjs" &&
    node --check "$RUNTIME_DIR/browser-daemon.mjs" &&
    node --check "$RUNTIME_DIR/browser-session.mjs" &&
    node --check "$RUNTIME_DIR/browser-ops.mjs" &&
    node --check "$RUNTIME_DIR/browser-inspect.mjs" &&
    node --check "$RUNTIME_DIR/browser-proxy.mjs" &&
    node --check "$RUNTIME_DIR/browser-scripts.mjs" &&
    bash -n "$RUNTIME_DIR/list-files.sh" &&
    bash -n "$RUNTIME_DIR/search-files.sh" &&
    bash -n "$RUNTIME_DIR/similar-paths.sh" &&
    python3 -c 'import ast,sys; ast.parse(open(sys.argv[1]).read())' "$RUNTIME_DIR/cache-runtime.py"
}

preview_caddyfile_validates() {
  REINTERSECT_PREVIEW_SECRET=dummy /opt/reintersect/bin/caddy validate \
    --config "$RUNTIME_DIR/preview.Caddyfile" --adapter caddyfile
}

write_browser_check() {
  cat >"$BROWSER_CHECK_SCRIPT" <<'NODE'
import { execFile, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";

const [mode, runtimeDir, manifestPath] = process.argv.slice(2);
const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
const stateDir = mkdtempSync("/tmp/rbv-");
const socketPath = `${stateDir}/daemon.sock`;
const root = "verify.reintersect.test";
const host = `3000-verify.${root}`;
const daemon = spawn("node", [`${runtimeDir}/browser-daemon.mjs`, stateDir], {
  stdio: "inherit",
  env: {
    ...process.env,
    REINTERSECT_BROWSER_PACKAGE_PATH: manifest.playwright.packagePath,
    REINTERSECT_CDP_PACKAGE_PATH: manifest.cdp.packagePath,
    REINTERSECT_BROWSER_LAUNCH_ARGS: JSON.stringify(manifest.playwright.launchArgs),
    REINTERSECT_BROWSER_IDLE_MS: "5000",
    REINTERSECT_PREVIEW_PROXY_ROOT: mode === "proxy" ? root : "",
  },
});
const exited = new Promise((resolve) => daemon.on("exit", resolve));

const fail = (message) => {
  console.error(`browser check: ${message}`);
  daemon.kill("SIGKILL");
  process.exit(1);
};

const op = async (id, name, params = {}) => {
  const request = Buffer.from(JSON.stringify({ id, op: name, params })).toString("base64");

  try {
    const { stdout } = await promisify(execFile)("node", [
      `${runtimeDir}/browser-client.mjs`,
      socketPath,
      request,
    ]);
    const response = JSON.parse(stdout);

    return response.resultFile === undefined
      ? response.result
      : JSON.parse(readFileSync(response.resultFile, "utf8")).result;
  } catch (error) {
    return fail(`${name}: ${error.stdout || error.message}`);
  }
};

const awaitExit = async () => {
  await Promise.race([exited, delay(30_000).then(() => fail("daemon did not exit"))]);
  if (existsSync(socketPath)) fail("socket left behind");
  rmSync(stateDir, { recursive: true, force: true });
};

for (const _attempt of Array.from({ length: 240 })) {
  if (existsSync(socketPath)) break;
  await delay(250);
}

if ((await op("ping", "ping")).ok !== true) fail("ping");

if (mode === "basic") {
  const page = await op("navigate", "navigate", {
    url: `data:text/html,<title>verify</title><button onclick="document.title='clicked'">go</button>`,
  });
  const ref = page.snapshot.match(/button "go" \[ref=(e\d+)\]/)?.[1];

  if (!page.snapshot.includes("[ref=") || ref === undefined) fail("snapshot has no refs");
  await op("click", "click", { ref, element: "go button" });

  const shot = await op("screenshot", "screenshot", { fileName: "verify.png" });

  if (readFileSync(shot.path).subarray(0, 8).toString("hex") !== "89504e470d0a1a0a") fail("not a png");

  const script = await op("script", "evalScript", {
    script: `async ({ page, cdp, CDP }) => {
      const session = await cdp();
      const { result } = await session.send("Runtime.evaluate", { expression: "6 * 7" });
      return { title: await page.title(), value: result.value, cdp: typeof CDP };
    }`,
    timeoutMs: 15_000,
  });

  if (script.value !== JSON.stringify({ title: "clicked", value: 42, cdp: "function" })) {
    fail(`script returned ${script.value}`);
  }
  await op("close", "close");
  await awaitExit();
  process.exit(0);
}

const accept = (key) =>
  createHash("sha1").update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest("base64");
const upstream = createServer((request, response) => {
  if (request.url !== "/events") {
    response.writeHead(200, { "content-type": "text/html" });
    response.end(`<title>${request.headers["x-forwarded-proto"]} ${request.headers.host}</title>`);
    return;
  }

  response.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" });
  for (const frame of [1, 2, 3]) {
    setTimeout(() => response.write(`data: tick ${frame}\n\n`), frame * 400);
  }
  setTimeout(() => response.end(), 2_000);
});

upstream.on("upgrade", (request, socket) => {
  socket.write(
    `HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept(request.headers["sec-websocket-key"])}\r\n\r\n`,
  );
  socket.on("data", (frame) => {
    const mask = frame.subarray(2, 6);
    const payload = Buffer.from(frame.subarray(6, 6 + (frame[1] & 0x7f)).map((byte, index) => byte ^ mask[index % 4]));
    const reply = Buffer.from(`echo:${payload}`);

    socket.write(Buffer.concat([Buffer.from([0x81, reply.length]), reply]));
  });
});
await new Promise((resolve) => upstream.listen(0, "127.0.0.1", resolve));

const opened = await op("preview", "openPreview", {
  url: `https://${host}/`,
  route: { host, port: upstream.address().port, protocol: "http" },
});

if (opened.title !== `https ${host}`) fail(`preview title ${opened.title}`);

const events = JSON.parse(
  (await op("events", "evaluate", {
    function: `() => new Promise((resolve) => {
      const started = performance.now();
      const frames = [];
      const source = new EventSource("/events");
      source.onmessage = () => {
        frames.push(Math.round(performance.now() - started));
        if (frames.length === 3) { source.close(); resolve(frames); }
      };
      setTimeout(() => resolve(frames), 5000);
    })`,
  })).value,
);

if (events.length !== 3 || events[0] > 1_500 || events[2] - events[0] < 400) {
  fail(`events arrived at ${events}`);
}

const echo = (await op("socket", "evaluate", {
  function: `() => new Promise((resolve) => {
    const socket = new WebSocket("wss://${host}/ws");
    socket.onopen = () => socket.send("ping");
    socket.onmessage = (event) => { resolve(event.data); socket.close(); };
    socket.onerror = () => resolve("error");
    setTimeout(() => resolve("timeout"), 5000);
  })`,
})).value;

if (echo !== JSON.stringify("echo:ping")) fail(`websocket returned ${echo}`);
daemon.kill("SIGTERM");
await awaitExit();
upstream.closeAllConnections();
upstream.close();
process.exit(0);
NODE
}

browser_daemon_roundtrip() {
  write_browser_check
  node "$BROWSER_CHECK_SCRIPT" "$1" "$RUNTIME_DIR" "$MANIFEST_PATH"
}

banner_is_login_shell_only() {
  test -f /etc/motd || return 1
  [ "$(sh -lc 'echo x')" = "x" ]
}

is_png() {
  head -c 8 "$1" | od -An -tx1 | tr -d ' \n' | grep -qi '^89504e470d0a1a0a$'
}

pillow_renders_truetype_text() {
  rm -f "$PILLOW_SCREENSHOT"
  python3 - "$PILLOW_SCREENSHOT" <<'PYTHON'
import subprocess
import sys

from PIL import Image, ImageDraw, ImageFont

font_file = subprocess.run(
    ["fc-match", "-f", "%{file}", "Inter"], capture_output=True, check=True, text=True
).stdout.strip()
image = Image.new("RGB", (360, 96), "white")
ImageDraw.Draw(image).text(
    (12, 28), "Reintersect", fill="black", font=ImageFont.truetype(font_file, 32)
)
image.save(sys.argv[1])
PYTHON
  is_png "$PILLOW_SCREENSHOT"
}

python_document_libraries_import() {
  python3 -c 'import docx, markdown, odf, openpyxl, pandas, pdfplumber, pptx, pypdf, pytesseract, reportlab, xlsxwriter'
}

docx_converts_to_pdf() {
  workdir="$(mktemp -d /tmp/reintersect-verify-documents.XXXXXX)"
  status=0
  python3 - "$workdir/verify.docx" <<'PYTHON' &&
import sys

from docx import Document

document = Document()
document.add_paragraph("Reintersect document check")
document.save(sys.argv[1])
PYTHON
    timeout 180 soffice "-env:UserInstallation=file://$workdir/profile" --headless \
      --convert-to pdf --outdir "$workdir" "$workdir/verify.docx" &&
    pdftotext "$workdir/verify.pdf" - | grep -qF "Reintersect document check" ||
    status=$?
  rm -rf "$workdir"
  return "$status"
}

boot_reports_status() {
  output="$(/opt/reintersect/boot.sh)"
  printf '%s\n' "$output" |
    grep -qE '^reintersect-boot image=[^ ]+ dbus=[01] avahi=[01] docker=[01] immutable=[01]$'
}

runtime_is_immutable() {
  attribute="$(lsattr -d /opt/reintersect 2>/dev/null | awk '{ print $1 }')"
  case "$attribute" in
    *i*) ;;
    *) return 2 ;;
  esac
  if sudo -n rm -f /opt/reintersect/runtime/command-runner.mjs >/dev/null 2>&1; then return 1; fi
  test -f /opt/reintersect/runtime/command-runner.mjs
}

mdns_publishes_and_resolves() {
  avahi-publish-address -R reintersect-verify.local 127.0.0.2 >/dev/null 2>&1 &
  publisher=$!
  resolved=1
  for _ in 1 2 3 4 5; do
    if avahi-resolve-host-name -4 reintersect-verify.local 2>/dev/null | grep -q 127.0.0.2; then
      resolved=0
      break
    fi
    sleep 1
  done
  kill "$publisher" >/dev/null 2>&1 || true
  wait "$publisher" 2>/dev/null || true
  return "$resolved"
}

user_in_docker_group() {
  id -nG | tr ' ' '\n' | grep -qx docker
}

unix_socket_roundtrip() {
  VERIFY_STATE_DIR="$STATE_DIR" node --input-type=module -e 'import net from "node:net";import {rm} from "node:fs/promises";const path=`${process.env.VERIFY_STATE_DIR}/verify.sock`;await rm(path,{force:true});const server=net.createServer((socket)=>socket.end("pong"));await new Promise((resolve)=>server.listen(path,resolve));const response=await new Promise((resolve,reject)=>{const client=net.connect(path);const chunks=[];client.on("data",(chunk)=>chunks.push(chunk));client.on("end",()=>resolve(Buffer.concat(chunks).toString()));client.on("error",reject);});server.close();await rm(path,{force:true});if(response!=="pong")process.exit(1);'
}

check identity-user test "$(whoami)" = reintersect
check identity-vercel-absent test '!' -e /vercel
check identity-vercel-references no_vercel_references
check identity-sudo sudo -n true
check identity-docker-group user_in_docker_group
check identity-state-writable state_directory_writable
check identity-state-directories state_directories_baked
check attachments-credential-directory attachment_directory_baked
check attachments-mount-directory attachment_mount_directory_baked
check attachments-config attachment_config_baked
check env-reintersect test "${REINTERSECT:-}" = 1
check env-reintersect-sandbox test "${REINTERSECT_SANDBOX:-}" = 1

check tool-node tool_matches node node --version
check tool-pnpm tool_matches pnpm pnpm --version
check tool-bun tool_matches bun bun --version
check tool-uv tool_matches uv uv --version
check tool-python tool_matches python python3 --version
check tool-rg tool_matches rg rg --version
check tool-gh tool_matches gh gh --version
check tool-jq tool_matches jq jq --version
check tool-tmux tool_matches tmux tmux -V
check tool-git-lfs tool_matches git-lfs git-lfs version
check tool-imagemagick tool_matches imagemagick imagemagick_version_output
check tool-ffmpeg tool_matches ffmpeg ffmpeg -version
check tool-pillow tool_matches pillow pillow_version_output
check tool-poppler tool_matches poppler pdftotext -v
check tool-pdftoppm pdftoppm -v
check tool-pdfinfo pdfinfo -v
check tool-qpdf tool_matches qpdf qpdf --version
check tool-ghostscript tool_matches ghostscript gs --version
check tool-pandoc tool_matches pandoc pandoc --version
check tool-tesseract tool_matches tesseract tesseract --version
check tool-libreoffice tool_matches libreoffice libreoffice_version_output
check tool-caddy tool_matches caddy /opt/reintersect/bin/caddy version
check tool-mount-s3 tool_matches mount-s3 mount-s3 --version
check tool-fd fd --version
check tool-bat bat --version
check tool-shellcheck shellcheck --version
check tool-yq /opt/reintersect/bin/yq --version
check tool-htop htop --version
check tool-strace strace -V

check fonts-pillow-truetype pillow_renders_truetype_text
check python-document-libraries python_document_libraries_import
check documents-docx-to-pdf docx_converts_to_pdf
check banner banner_is_login_shell_only
check runtime-scripts runtime_scripts_parse
check runtime-caddyfile preview_caddyfile_validates
check runtime-browser browser_daemon_roundtrip basic
check runtime-browser-proxy browser_daemon_roundtrip proxy

check boot-reports boot_reports_status
immutable_result=0
runtime_is_immutable || immutable_result=$?
if [ "$immutable_result" -eq 0 ]; then
  record runtime-immutable 0
elif [ "$immutable_result" -eq 2 ]; then
  log "warn runtime-immutable"
else
  record runtime-immutable 1
fi
check docker-info docker info
if [ "$no_network" -eq 0 ]; then
  check docker-hello-world docker run --rm hello-world
fi

if mdns_publishes_and_resolves >/dev/null 2>&1; then
  record mdns 0
elif [ "$soft_mdns" -eq 1 ]; then
  log "warn mdns"
else
  record mdns 1
fi

check unix-socket unix_socket_roundtrip

if [ "$failures" -gt 0 ]; then
  log "verify: $failures check(s) failed"
  exit 1
fi

if [ "$json_mode" -eq 1 ]; then
  cat "$MANIFEST_PATH"
fi
