#!/usr/bin/env bash
set -euo pipefail

MANIFEST_PATH=/etc/reintersect/image.json
WORKSPACE_DIR=/reintersect/sandbox
STATE_DIR="$WORKSPACE_DIR/.reintersect"
ATTACHMENT_DIR="$WORKSPACE_DIR/.reintersect-attachments"
ATTACHMENT_MOUNT_DIR=/mnt/reintersect-attachments
RUNTIME_DIR=/opt/reintersect/runtime
HARNESS_INDEX=/opt/reintersect/harness/bootstraps.json
AGENT_PLUGIN_DIR=/opt/reintersect/agent-plugin
APP_BUILDER_SKILL=/opt/reintersect/skills/reintersect-app-builder/SKILL.md
MEMORY_HOOK=/opt/reintersect/bin/reintersect-memory-hook
BROWSER_CHECK_SCRIPT=/tmp/reintersect-verify-browser.mjs
GATEWAY_CHECK_SCRIPT=/tmp/reintersect-verify-gateway.mjs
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
  if output="$("$@" 2>&1 >/dev/null)"; then
    record "$name" 0
  else
    record "$name" 1
    printf '%s\n' "$output" | tail -n 5 | while IFS= read -r line; do log "  $name: $line"; done
  fi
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
    node --check "$RUNTIME_DIR/preview-control.mjs" &&
    node --check "$RUNTIME_DIR/preview-gateway.mjs" &&
    node --check "$RUNTIME_DIR/preview-preload.mjs" &&
    node --check "$RUNTIME_DIR/preview-warm.mjs" &&
    node --check "$RUNTIME_DIR/review-program.mjs" &&
    bash -n "$RUNTIME_DIR/list-files.sh" &&
    bash -n "$RUNTIME_DIR/search-files.sh" &&
    bash -n "$RUNTIME_DIR/similar-paths.sh" &&
    python3 -c 'import ast,sys; ast.parse(open(sys.argv[1]).read())' "$RUNTIME_DIR/cache-runtime.py"
}

harness_field() {
  jq -er --arg harness "$1" --arg field "$2" '.[$harness][$field]' "$HARNESS_INDEX"
}

harness_cli_matches() {
  directory="$(harness_field "$1" directory)" || return 1
  pinned="$(jq -er --arg package "$2" '.dependencies[$package]' "$directory/package.json")" || return 1
  recorded="$(jq -r --arg harness "$1" '.harness[$harness]' "$MANIFEST_PATH")"
  detected="$(detect_version "$directory/node_modules/.bin/$3" --version)"
  [ "$detected" = "$pinned" ] && [ "$recorded" = "$pinned" ]
}

harness_markers_baked() {
  for harness in claudeCode codex; do
    directory="$(harness_field "$harness" directory)" || return 1
    marker="$(harness_field "$harness" marker)" || return 1
    [ "$(stat -c '%F %U' "$directory/$marker" 2>/dev/null)" = "regular empty file reintersect" ] || return 1
  done
}

agent_plugin_verified() {
  (cd "$AGENT_PLUGIN_DIR" && sha256sum --check --status reintersect-agent.mjs.sha256)
}

npm_install_scripts_allowed() {
  allowed=",$(npm config get allow-scripts),"
  [[ "$allowed" == *,esbuild,* && "$allowed" == *,workerd,* ]]
}

app_builder_skill_baked() {
  [ "$(jq -er '.appBuilder.skill' "$MANIFEST_PATH")" = "$APP_BUILDER_SKILL" ] &&
    head -n 2 "$APP_BUILDER_SKILL" | grep -qx 'name: reintersect-app-builder'
}

memory_hook_silent_without_recall() {
  test -x "$MEMORY_HOOK" || return 1
  output="$(printf '{}' | env -u REINTERSECT_AGENT_RECALL_ONLY -u REINTERSECT_API_KEY \
    "$MEMORY_HOOK" claudeCode user-prompt 2>&1)" || return 1
  [ -z "$output" ]
}

hook_configs_parse() {
  for config in /etc/claude-code/managed-settings.json /etc/codex/hooks.json; do
    jq -e --arg hook "$MEMORY_HOOK " \
      '[.hooks[][].hooks[].command | startswith($hook)] | length > 0 and all' "$config" || return 1
  done
  python3 -c 'import sys, tomllib; tomllib.load(open(sys.argv[1], "rb"))' /etc/codex/config.toml
}

write_gateway_check() {
  cat >"$GATEWAY_CHECK_SCRIPT" <<'NODE'
import { execFile } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer, request } from "node:http";
import { setTimeout as delay } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";

const [runtimeDir] = process.argv.slice(2);
const runtime = (file) => import(pathToFileURL(`${runtimeDir}/${file}`).href);
const { createPreviewGateway } = await runtime("preview-gateway.mjs");
const { warmPreview } = await runtime("preview-warm.mjs");
const secret = "verify-preview-secret";
const host = "5173-verify.verify.reintersect.test";
const stateDir = mkdtempSync("/tmp/rpg-");
const socketPath = `${stateDir}/control.sock`;
const modules = {
  "/@vite/client": "export {};",
  "/src/main.js": 'import "./dep.js";',
  "/src/dep.js": "export const ready = true;",
};

const fail = (message) => {
  console.error(`preview gateway check: ${message}`);
  rmSync(stateDir, { recursive: true, force: true });
  process.exit(1);
};

setTimeout(() => fail("timed out"), 30_000).unref();

const accept = (key) =>
  createHash("sha1").update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest("base64");
const listening = (server) =>
  new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server.address().port)));
const app = createServer((incoming, response) => {
  if (Object.keys(incoming.headers).some((name) => name.startsWith("x-reintersect-preview-"))) {
    response.writeHead(500).end();
    return;
  }

  if (incoming.url === "/events") {
    response.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" });
    response.flushHeaders();
    for (const frame of [1, 2, 3]) {
      setTimeout(() => response.write(`data: tick ${frame}\n\n`), frame * 300);
    }
    setTimeout(() => response.end(), 1_200);
    return;
  }

  if (modules[incoming.url] !== undefined) {
    response.writeHead(200, { "content-type": "text/javascript" });
    response.end(modules[incoming.url]);
    return;
  }

  const title = `${incoming.headers["x-forwarded-proto"]} ${incoming.headers.host}`;

  response.writeHead(200, { "content-type": "text/html" });
  response.end(
    `<!doctype html><title>${title}</title>` +
      '<script type="module" src="/@vite/client"></script>' +
      '<script type="module" src="/src/main.js"></script>',
  );
});

app.on("upgrade", (incoming, socket) => {
  socket.write(
    `HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept(incoming.headers["sec-websocket-key"])}\r\n\r\n`,
  );
  socket.on("data", (frame) => {
    const mask = frame.subarray(2, 6);
    const payload = Buffer.from(frame.subarray(6, 6 + (frame[1] & 0x7f)).map((byte, index) => byte ^ mask[index % 4]));
    const reply = Buffer.from(`echo:${payload}`);

    socket.write(Buffer.concat([Buffer.from([0x81, reply.length]), reply]));
  });
});

const appPort = await listening(app);
const idle = createServer();
const idlePort = await listening(idle);

await new Promise((resolve) => idle.close(resolve));

const gateway = await createPreviewGateway({ secret, socketPath, port: 0, host: "127.0.0.1" });
const routed = (port) => ({
  "x-reintersect-preview-secret": secret,
  "x-reintersect-preview-port": String(port),
  "x-reintersect-preview-host": host,
  "x-reintersect-preview-protocol": "http",
  "x-forwarded-proto": "https",
});
const get = (path, headers) =>
  new Promise((resolve, reject) => {
    const started = performance.now();

    request({ host: "127.0.0.1", port: gateway.port, path, headers, agent: false }, (response) => {
      const chunks = [];
      const arrivals = [];

      response.on("data", (chunk) => {
        chunks.push(chunk);
        arrivals.push(performance.now() - started);
      });
      response.on("end", () =>
        resolve({
          status: response.statusCode,
          headers: response.headers,
          body: Buffer.concat(chunks).toString(),
          arrivals,
        }),
      );
    })
      .on("error", reject)
      .end();
  });

const forbidden = await get("/", {});

if (forbidden.status !== 403) fail(`unauthenticated request answered ${forbidden.status}`);

const page = await get("/", routed(appPort));

if (page.status !== 200 || !page.body.includes(`<title>https ${host}</title>`)) {
  fail(`routed request answered ${page.status}`);
}
if (!String(page.headers["server-timing"]).includes("rei-app")) fail("no rei-app server timing");

const events = await get("/events", routed(appPort));
const frames = events.body.match(/data: tick \d/g) ?? [];

if (frames.length !== 3 || events.arrivals.at(-1) - events.arrivals[0] < 300) {
  fail(`events arrived at ${events.arrivals}`);
}

const echo = await new Promise((resolve) => {
  const key = randomBytes(16).toString("base64");
  const upgrade = request({
    host: "127.0.0.1",
    port: gateway.port,
    path: "/ws",
    agent: false,
    headers: {
      ...routed(appPort),
      connection: "Upgrade",
      upgrade: "websocket",
      "sec-websocket-key": key,
      "sec-websocket-version": "13",
    },
  });

  upgrade.on("upgrade", (response, socket) => {
    const mask = randomBytes(4);
    const payload = Buffer.from("ping").map((byte, index) => byte ^ mask[index % 4]);

    if (response.headers["sec-websocket-accept"] !== accept(key)) resolve("bad accept");
    socket.on("data", (frame) => {
      resolve(frame.subarray(2, 2 + (frame[1] & 0x7f)).toString());
      socket.destroy();
    });
    socket.write(Buffer.concat([Buffer.from([0x81, 0x80 | payload.length]), mask, payload]));
  });
  upgrade.on("response", (response) => resolve(`status ${response.statusCode}`));
  upgrade.on("error", (error) => resolve(error.message));
  upgrade.end();
});

if (echo !== "echo:ping") fail(`websocket returned ${echo}`);

const waiting = await get("/", routed(idlePort));

if (waiting.status !== 503 || waiting.body !== '{"error":"waiting_for_server"}') {
  fail(`idle port answered ${waiting.status} ${waiting.body}`);
}

const quote = (value) => `'${value.replaceAll("'", "'\\''")}'`;
const warmCommand = [
  "curl --silent --show-error --max-time 2",
  `--unix-socket ${quote(socketPath)}`,
  "-X POST -H 'content-type: application/json'",
  `--data ${quote(JSON.stringify({ port: appPort, protocol: "http", host }))}`,
  "http://gateway/warm",
].join(" ");
const accepted = await promisify(execFile)("bash", [
  "-c",
  `${warmCommand} --write-out '\n%{http_code}'`,
]).catch((error) => fail(`warm request failed: ${error.message}`));

if (accepted.stdout.trim().split("\n").at(-1) !== "202") {
  fail(`warm request answered ${accepted.stdout}`);
}

const controlStatus = () =>
  new Promise((resolve, reject) => {
    request({ socketPath, path: "/status", agent: false }, (response) => {
      const chunks = [];

      response.on("data", (chunk) => chunks.push(chunk));
      response.on("end", () => resolve(JSON.parse(Buffer.concat(chunks).toString())));
    })
      .on("error", reject)
      .end();
  });
const settledWarm = async () => {
  for (const _attempt of Array.from({ length: 100 })) {
    const status = (await controlStatus()).warms[appPort];

    if (status?.state !== "running") return status;
    await delay(100);
  }
};
const status = await settledWarm();

if (status?.state !== "done" || status.modules !== Object.keys(modules).length - 1) {
  fail(`warm status ${JSON.stringify(status)}`);
}

const warm = await warmPreview({ port: appPort, host });
const crawled = ["/src/main.js", "/src/dep.js"].every((url) => warm.urls.includes(url));

if (warm.vite !== true || !crawled) {
  fail(`warm crawled ${JSON.stringify(warm)}`);
}

await gateway.close();
app.closeAllConnections();
app.close();
rmSync(stateDir, { recursive: true, force: true });
process.exit(0);
NODE
}

preview_gateway_roundtrip() {
  write_gateway_check
  (cd "$RUNTIME_DIR" && node "$GATEWAY_CHECK_SCRIPT" "$RUNTIME_DIR")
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
    REINTERSECT_BROWSER_LOCALE: "en-GB",
    REINTERSECT_BROWSER_TIMEZONE: "Europe/Dublin",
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
  if (shot.width !== 2560 || shot.height !== 1600) fail(`screenshot is ${shot.width}x${shot.height}`);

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

  const samples = {
    dashboard: [
      `-apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display", "SF Pro", "Geist Variable", ui-sans-serif, system-ui, sans-serif, "Apple Color Emoji", "Segoe UI Emoji", "Segoe UI Symbol", "Noto Color Emoji"`,
      "Reintersect",
    ],
    system: ["system-ui", "Reintersect"],
    web: [
      `-apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif, "Apple Color Emoji", "Segoe UI Emoji"`,
      "Reintersect",
    ],
    mono: [
      `ui-monospace, SFMono-Regular, "SF Mono", Menlo, "Geist Mono Variable", Monaco, Consolas, "Liberation Mono", "Courier New", monospace`,
      "Reintersect",
    ],
    emoji: ["system-ui", "\u{1F642}\u{1F44D}"],
  };
  const fontsPage = Object.entries(samples)
    .map(([id, [stack, text]]) => `<p id="${id}" style='font-family: ${stack}'>${text}</p>`)
    .join("");

  await op("fonts-page", "navigate", { url: `data:text/html;charset=utf-8,${encodeURIComponent(fontsPage)}` });

  const rendering = await op("rendering", "evalScript", {
    script: `async ({ page, cdp }) => {
      const session = await cdp();
      await session.send("DOM.enable");
      await session.send("CSS.enable");
      const { root } = await session.send("DOM.getDocument");
      const fonts = {};
      for (const id of ${JSON.stringify(Object.keys(samples))}) {
        const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector: "#" + id });
        const { fonts: used } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
        fonts[id] = used.map((font) => font.familyName).join(",");
      }
      const environment = await page.evaluate(() => ({
        devicePixelRatio,
        language: navigator.language,
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      }));
      return { fonts, ...environment };
    }`,
    timeoutMs: 15_000,
  });
  const expected = {
    fonts: {
      dashboard: "SF Pro Text",
      system: "SF Pro Text",
      web: "SF Pro Text",
      mono: "SF Mono",
      emoji: "Apple Color Emoji",
    },
    devicePixelRatio: 2,
    language: "en-GB",
    timeZone: "Europe/Dublin",
  };

  if (rendering.value !== JSON.stringify(expected)) fail(`rendering returned ${rendering.value}`);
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

resolves_to() {
  expected="$1"
  shift
  for family in "$@"; do
    [ "$(fc-match -f '%{family[0]}' "$family")" = "$expected" ] || return 1
  done
}

fonts_resolve_like_a_mac() {
  resolves_to 'SF Pro Text' 'sans\-serif' sans 'system\-ui' 'ui\-sans\-serif' '\-apple\-system' \
    BlinkMacSystemFont 'SF Pro' 'SF Pro Text' 'SF UI Text' '.SF NS' '.SF NS Text' 'Segoe UI' &&
    resolves_to 'SF Pro Display' 'SF Pro Display' 'SF UI Display' '.SF NS Display' &&
    resolves_to 'SF Mono' 'ui\-monospace' 'SFMono\-Regular' 'SF Mono' Menlo Monaco Consolas &&
    resolves_to 'Apple Color Emoji' emoji 'Noto Color Emoji' 'Segoe UI Emoji' &&
    resolves_to 'Liberation Sans' Arial &&
    resolves_to Carlito Calibri &&
    resolves_to Caladea Cambria &&
    [ "$(fc-match -f '%{hintstyle} %{rgba}' sans)" = '0 5' ]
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
check tool-mount-s3 tool_matches mount-s3 mount-s3 --version
check tool-fd fd --version
check tool-bat bat --version
check tool-shellcheck shellcheck --version
check tool-yq /opt/reintersect/bin/yq --version
check tool-htop htop --version
check tool-strace strace -V

check fonts-pillow-truetype pillow_renders_truetype_text
check fonts-aliases fonts_resolve_like_a_mac
check python-document-libraries python_document_libraries_import
check documents-docx-to-pdf docx_converts_to_pdf
check banner banner_is_login_shell_only
check runtime-scripts runtime_scripts_parse
check runtime-preview-gateway preview_gateway_roundtrip
check runtime-browser browser_daemon_roundtrip basic
check runtime-browser-proxy browser_daemon_roundtrip proxy
check harness-claude-code harness_cli_matches claudeCode @anthropic-ai/claude-code claude
check harness-codex harness_cli_matches codex @openai/codex codex
check harness-markers harness_markers_baked
check agent-plugin agent_plugin_verified
check app-builder-skill app_builder_skill_baked
check npm-allow-scripts npm_install_scripts_allowed
check agent-memory-hook memory_hook_silent_without_recall
check agent-hook-configs hook_configs_parse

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
