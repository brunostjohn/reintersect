import { mkdir, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { connect, createServer } from "node:net";
import { pathToFileURL } from "node:url";
import { runOp } from "./browser-ops.mjs";
import {
  BROWSER_PID_FILE,
  BROWSER_RESULT_DIR,
  BROWSER_SCREENSHOT_DIR,
  BROWSER_SOCKET_FILE,
  BrowserOpError,
  encodeLine,
  IDLE_MS,
  INLINE_RESULT_MAX_BYTES,
  readLine,
  REMOTE_DEBUGGING_PORT,
} from "./browser-protocol.mjs";
import { createPreviewProxy, generateProxyCertificate } from "./browser-proxy.mjs";
import { openContext } from "./browser-session.mjs";

const SAFE_ID = /^[A-Za-z0-9_-]{1,128}$/;
const SHUTDOWN_GRACE_MS = 10_000;
const PROBE_TIMEOUT_MS = 2_000;
const ANSI_ESCAPE = /\u001b\[[0-9;]*m/g;

const [stateDir] = process.argv.slice(2);
const socketPath = `${stateDir}/${BROWSER_SOCKET_FILE}`;
const pidPath = `${stateDir}/${BROWSER_PID_FILE}`;
const resultDir = `${stateDir}/${BROWSER_RESULT_DIR}`;
const screenshotDir = `${stateDir}/${BROWSER_SCREENSHOT_DIR}`;
const proxyRoot = process.env.REINTERSECT_PREVIEW_PROXY_ROOT ?? "";
const idleMs = Number(process.env.REINTERSECT_BROWSER_IDLE_MS) || IDLE_MS;

const answersPing = () => {
  const socket = connect(socketPath);
  const answered = Promise.withResolvers();
  const timer = setTimeout(() => answered.resolve(false), PROBE_TIMEOUT_MS);

  socket.once("error", () => answered.resolve(false));
  socket.once("connect", () => {
    socket.write(encodeLine({ id: "startup-probe", op: "ping", params: {} }));
    readLine(socket).then(
      () => answered.resolve(true),
      () => answered.resolve(false),
    );
  });

  return answered.promise.finally(() => {
    clearTimeout(timer);
    socket.destroy();
  });
};

if (await answersPing()) process.exit(0);

await rm(socketPath, { force: true });
await Promise.all(
  [stateDir, resultDir, screenshotDir].map((dir) => mkdir(dir, { recursive: true, mode: 0o700 })),
);
await writeFile(pidPath, `${process.pid}\n`);

const loadCdp = () => {
  const cdpPath = process.env.REINTERSECT_CDP_PACKAGE_PATH;

  if (!cdpPath) return undefined;

  try {
    return createRequire(import.meta.url)(cdpPath);
  } catch {
    return undefined;
  }
};

const certificate =
  proxyRoot === ""
    ? undefined
    : await generateProxyCertificate({ dir: `${stateDir}/proxy`, root: proxyRoot });
const proxy = certificate === undefined ? undefined : await createPreviewProxy(certificate);
const proxyArgs =
  proxy === undefined
    ? []
    : [
        `--host-resolver-rules=MAP *.${proxyRoot} 127.0.0.1:${proxy.port}`,
        `--ignore-certificate-errors-spki-list=${certificate.pin}`,
      ];
const playwright = await import(
  pathToFileURL(`${process.env.REINTERSECT_BROWSER_PACKAGE_PATH}/index.mjs`).href
);
const browser = await playwright.chromium.launch({
  headless: true,
  args: [
    ...JSON.parse(process.env.REINTERSECT_BROWSER_LAUNCH_ARGS || "[]"),
    `--remote-debugging-port=${REMOTE_DEBUGGING_PORT}`,
    ...proxyArgs,
  ],
});
const session = {
  browser,
  playwright,
  CDP: loadCdp(),
  stateDir,
  proxy,
  proxyRoot,
  idleMs,
  startedAt: new Date().toISOString(),
  context: undefined,
  tabs: [],
  current: undefined,
};

await openContext(session);

const probe = await session.context.newPage();
const hasPrivateApis =
  typeof probe._snapshotForAI === "function" && typeof probe._evaluateFunction === "function";

await probe.close();
if (!hasPrivateApis) {
  process.stderr.write("browser-daemon: Playwright no longer exposes _snapshotForAI\n");
  await browser.close();
  await rm(pidPath, { force: true });
  process.exit(1);
}

const state = { queue: Promise.resolve(), idleTimer: undefined, inFlight: 0, closing: false };

const shutdown = async (exitCode = 0) => {
  if (state.closing) return;

  state.closing = true;
  clearTimeout(state.idleTimer);
  setTimeout(() => process.exit(1), SHUTDOWN_GRACE_MS).unref();
  server.close();
  await session.context?.close().catch(() => undefined);
  await browser.close().catch(() => undefined);
  await proxy?.close();
  await Promise.all([
    rm(socketPath, { force: true }),
    rm(pidPath, { force: true }),
    rm(screenshotDir, { recursive: true, force: true }),
    rm(resultDir, { recursive: true, force: true }),
  ]);
  process.exit(exitCode);
};

const armIdleTimer = () => {
  clearTimeout(state.idleTimer);
  if (state.inFlight === 0) state.idleTimer = setTimeout(() => shutdown(), idleMs);
};

const toWireError = (error) => {
  if (error instanceof BrowserOpError) {
    return {
      code: error.code,
      message: error.message,
      ...(error.context === undefined ? {} : { context: error.context }),
    };
  }

  const message = error instanceof Error ? error.message : String(error);

  if (error instanceof Error && error.name === "TimeoutError") {
    return { code: "TIMEOUT", message: message.replaceAll(ANSI_ESCAPE, "") };
  }
  if (message.includes("net::ERR_")) {
    return {
      code: "NAVIGATION",
      message: message.split("\n")[0],
      context: { error: message.replaceAll(ANSI_ESCAPE, "") },
    };
  }

  return { code: "INTERNAL", message: message.replaceAll(ANSI_ESCAPE, "") };
};

const execute = async ({ id, op, params }) => {
  try {
    return { id, ok: true, result: await runOp(session, op, params) };
  } catch (error) {
    return { id, ok: false, error: toWireError(error) };
  }
};

const encodeResponse = async (response) => {
  const line = encodeLine(response);

  if (!response.ok || Buffer.byteLength(line) <= INLINE_RESULT_MAX_BYTES) return line;

  const resultFile = `${resultDir}/${response.id}.json`;

  await writeFile(resultFile, line);

  return encodeLine({ id: response.id, ok: true, resultFile });
};

const parseRequest = (line) => {
  try {
    const request = JSON.parse(line);

    return SAFE_ID.test(String(request.id)) && typeof request.op === "string" ? request : undefined;
  } catch {
    return undefined;
  }
};

const handleConnection = async (socket) => {
  socket.on("error", () => undefined);
  state.inFlight += 1;
  clearTimeout(state.idleTimer);

  const request = parseRequest(await readLine(socket).catch(() => ""));
  const run = state.queue.then(() =>
    request === undefined
      ? {
          id: null,
          ok: false,
          error: { code: "INVALID_PARAMS", message: "Expected one JSON line { id, op, params }" },
        }
      : execute(request),
  );

  state.queue = run.then(
    () => undefined,
    () => undefined,
  );

  socket.end(await encodeResponse(await run));
};

const server = createServer((socket) => {
  handleConnection(socket)
    .catch(() => socket.destroy())
    .finally(() => {
      state.inFlight -= 1;
      armIdleTimer();
    });
});

process.on("SIGTERM", () => shutdown());
process.on("SIGINT", () => shutdown());
process.on("unhandledRejection", (reason) => {
  process.stderr.write(`browser-daemon: unhandled rejection ${reason}\n`);
});
browser.on("disconnected", () => shutdown());
server.once("error", (error) => {
  process.stderr.write(`browser-daemon: ${error.message}\n`);
  shutdown(1);
});
await new Promise((resolve) => server.listen(socketPath, resolve));
armIdleTimer();
