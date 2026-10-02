import { timingSafeEqual } from "node:crypto";
import { chmod, mkdir, rm } from "node:fs/promises";
import { createServer, Agent as HttpAgent, request as httpRequest } from "node:http";
import { Agent as HttpsAgent, request as httpsRequest } from "node:https";
import { connect as netConnect } from "node:net";
import { dirname } from "node:path";
import { pipeline } from "node:stream";
import { connect as tlsConnect } from "node:tls";
import { pathToFileURL } from "node:url";
import { createPreloadRecorder, openPreloadExchange } from "./preview-preload.mjs";
import { warmPreview } from "./preview-warm.mjs";

const PORT_PATTERN =
  /^(102[4-9]|10[3-9][0-9]|1[1-9][0-9]{2}|[2-9][0-9]{3}|[1-5][0-9]{4}|6[0-4][0-9]{3}|65[0-4][0-9]{2}|655[0-2][0-9]|6553[0-5])$/;
const RESERVED_PORTS = new Set(["2019", "2375", "2376", "3199"]);
const HOST_PATTERN = /^[a-z0-9][a-z0-9.-]+(:[0-9]{1,5})?$/;
const SCHEME_PATTERN = /^https?$/;
const PROTOCOLS = new Set(["http", "https"]);
const PREVIEW_HEADER_PREFIX = "x-reintersect-preview-";
const HOP_BY_HOP = new Set([
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "proxy-connection",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
]);
const WAITING_BODY = '{"error":"waiting_for_server"}';
const UNAVAILABLE_HEADERS = {
  "content-type": "application/json",
  "cache-control": "private, no-store",
  "retry-after": "2",
  "content-length": String(WAITING_BODY.length),
};
const RAW_FORBIDDEN = "HTTP/1.1 403 Forbidden\r\ncontent-length: 0\r\nconnection: close\r\n\r\n";
const RAW_UNAVAILABLE = [
  "HTTP/1.1 503 Service Unavailable",
  ...Object.entries(UNAVAILABLE_HEADERS).map(([name, value]) => `${name}: ${value}`),
  "connection: close",
  "",
  WAITING_BODY,
].join("\r\n");
const SERVER_OPTIONS = {
  noDelay: true,
  keepAliveTimeout: 65_000,
  headersTimeout: 66_000,
  requestTimeout: 0,
};
const AGENT_OPTIONS = { keepAlive: true, maxFreeSockets: 64 };

const secretMatches = (expected, received) => {
  const candidate = Buffer.from(received ?? "");

  return (
    candidate.length > 0 &&
    candidate.length === expected.length &&
    timingSafeEqual(candidate, expected)
  );
};

const validTarget = ({ port, host, protocol }) =>
  PORT_PATTERN.test(port) &&
  !RESERVED_PORTS.has(port) &&
  HOST_PATTERN.test(host) &&
  PROTOCOLS.has(protocol);

const authorizedTarget = (headers, secret) => {
  const port = headers["x-reintersect-preview-port"] ?? "";
  const host = headers["x-reintersect-preview-host"] ?? "";
  const scheme = headers["x-forwarded-proto"] ?? "";
  const protocol = headers["x-reintersect-preview-protocol"] ?? "";

  if (!secretMatches(secret, headers["x-reintersect-preview-secret"])) return undefined;
  if (!validTarget({ port, host, protocol }) || !SCHEME_PATTERN.test(scheme)) return undefined;

  return { port: Number(port), host, servername: host.split(":")[0], scheme, protocol };
};

const warmTarget = (body) => {
  const { port, protocol, host } = body ?? {};

  if (!Number.isInteger(port) || typeof host !== "string") return undefined;
  if (!validTarget({ port: String(port), host, protocol })) return undefined;

  return { port, protocol, host };
};

const endToEndEntries = (headers) => {
  const listed = new Set(
    (headers.connection ?? "").split(",").map((token) => token.trim().toLowerCase()),
  );

  return Object.entries(headers).filter(([name]) => !HOP_BY_HOP.has(name) && !listed.has(name));
};

const upstreamHeaders = (request, target) => ({
  ...Object.fromEntries(
    endToEndEntries(request.headers).filter(([name]) => !name.startsWith(PREVIEW_HEADER_PREFIX)),
  ),
  host: target.host,
  "x-forwarded-host": target.host,
  "x-forwarded-proto": target.scheme,
  "x-forwarded-for": [request.headers["x-forwarded-for"], request.socket.remoteAddress]
    .filter(Boolean)
    .join(", "),
});

const responseHeaders = (upstreamResponse, appMs) => {
  const timing = `rei-app;dur=${appMs.toFixed(1)}`;
  const appTiming = upstreamResponse.headers["server-timing"];

  return {
    ...Object.fromEntries(endToEndEntries(upstreamResponse.headers)),
    "server-timing": appTiming === undefined ? timing : `${appTiming}, ${timing}`,
  };
};

const rawRequestHead = (request, target) =>
  [
    `${request.method} ${request.url} HTTP/${request.httpVersion}`,
    ...Object.entries({
      ...upstreamHeaders(request, target),
      connection: "upgrade",
      upgrade: request.headers.upgrade,
    }).flatMap(([name, value]) =>
      Array.isArray(value) ? value.map((item) => `${name}: ${item}`) : [`${name}: ${value}`],
    ),
    "",
    "",
  ].join("\r\n");

const answerUnavailable = (response) => {
  if (response.headersSent) {
    response.destroy();
    return;
  }

  response.writeHead(503, UNAVAILABLE_HEADERS);
  response.end(WAITING_BODY);
};

const describeError = (error) =>
  (error instanceof Error ? error.message : String(error)).replaceAll(/\s+/g, " ");

const startWarm = (warms, target) => {
  const startedAt = performance.now();
  const finish = (state, modules) =>
    warms.set(target.port, { state, modules, startedAt, endedAt: performance.now() });

  warms.set(target.port, { state: "running", modules: 0, startedAt });
  warmPreview(target).then(
    (result) => finish("done", result.modules),
    (error) => {
      finish("failed", 0);
      process.stderr.write(
        `preview-gateway: warm for port ${target.port} failed: ${describeError(error)}\n`,
      );
    },
  );
};

const isUnwarmed = (warms, port) => (warms.get(port)?.state ?? "failed") === "failed";

const forwardRequest =
  ({ secret, agents, recorder, warms }) =>
  (request, response) => {
    const target = authorizedTarget(request.headers, secret);

    if (target === undefined) {
      response.writeHead(403, { "content-length": "0" }).end();
      return;
    }

    if (request.headers["sec-fetch-dest"] === "document" && isUnwarmed(warms, target.port)) {
      startWarm(warms, { port: target.port, protocol: target.protocol, host: target.host });
    }

    const preload = openPreloadExchange({ recorder, request, port: target.port });
    const send = target.protocol === "https" ? httpsRequest : httpRequest;
    const startedAt = performance.now();
    const upstream = send({
      host: "127.0.0.1",
      port: target.port,
      method: request.method,
      path: request.url,
      headers: preload.forwardHeaders(upstreamHeaders(request, target)),
      agent: agents[target.protocol],
      ...(target.protocol === "https"
        ? { rejectUnauthorized: false, servername: target.servername }
        : {}),
    });

    upstream.on("response", (upstreamResponse) => {
      const headers = responseHeaders(upstreamResponse, performance.now() - startedAt);

      if (preload.respond({ response, upstreamResponse, headers })) return;

      response.writeHead(upstreamResponse.statusCode ?? 502, headers);
      response.flushHeaders();
      pipeline(upstreamResponse, response, () => undefined);
    });
    upstream.on("error", () => answerUnavailable(response));
    response.on("close", () => upstream.destroy());
    request.pipe(upstream);
  };

const connectUpstream = (target) =>
  target.protocol === "https"
    ? tlsConnect({
        host: "127.0.0.1",
        port: target.port,
        servername: target.servername,
        rejectUnauthorized: false,
      })
    : netConnect(target.port, "127.0.0.1");

const forwardUpgrade =
  ({ secret, upgraded }) =>
  (request, socket, head) => {
    const target = authorizedTarget(request.headers, secret);

    socket.on("error", () => socket.destroy());
    if (target === undefined) {
      socket.end(RAW_FORBIDDEN);
      return;
    }

    const upstream = connectUpstream(target);
    const link = { open: false };

    upgraded.add(socket);
    upgraded.add(upstream);
    upstream.setNoDelay(true);
    upstream.once(target.protocol === "https" ? "secureConnect" : "connect", () => {
      link.open = true;
      upstream.write(rawRequestHead(request, target));
      if (head.length > 0) upstream.write(head);
      socket.pipe(upstream);
      upstream.pipe(socket);
    });
    upstream.on("error", () => {
      if (!link.open) socket.end(RAW_UNAVAILABLE);
    });
    upstream.on("close", () => {
      upgraded.delete(upstream);
      if (link.open) socket.destroy();
    });
    socket.on("close", () => {
      upgraded.delete(socket);
      upstream.destroy();
    });
  };

const answerJson = (response, status, payload) => {
  const body = JSON.stringify(payload);

  response.writeHead(status, {
    "content-type": "application/json",
    "content-length": String(Buffer.byteLength(body)),
  });
  response.end(body);
};

const parseJson = (text) => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

const readJson = (request) =>
  new Promise((resolve) => {
    const chunks = [];

    request.on("data", (chunk) => chunks.push(chunk));
    request.on("error", () => resolve(undefined));
    request.on("end", () => resolve(parseJson(Buffer.concat(chunks).toString("utf8"))));
  });

const warmStatus = ({ state, modules, startedAt, endedAt }) => ({
  state,
  modules,
  ms: Math.round((endedAt ?? performance.now()) - startedAt),
});

const answerWarm = ({ response, warms, target }) => {
  if (target === undefined) {
    answerJson(response, 400, { error: "invalid_request" });
    return;
  }
  if (warms.get(target.port)?.state === "running") {
    answerJson(response, 202, { status: "running" });
    return;
  }

  answerJson(response, 202, { status: "started" });
  startWarm(warms, target);
};

const answerControl = (warms) => (request, response) => {
  if (request.method === "POST" && request.url === "/warm") {
    readJson(request).then((body) => answerWarm({ response, warms, target: warmTarget(body) }));
    return;
  }
  if (request.method === "GET" && request.url === "/status") {
    const statuses = [...warms].map(([port, warm]) => [port, warmStatus(warm)]);

    answerJson(response, 200, { warms: Object.fromEntries(statuses) });
    return;
  }

  answerJson(response, 404, { error: "not_found" });
};

const listen = (server, ...address) =>
  new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(...address, () => {
      server.off("error", reject);
      resolve();
    });
  });

const listenControl = async (socketPath, warms) => {
  const control = createServer(answerControl(warms));

  await mkdir(dirname(socketPath), { recursive: true, mode: 0o700 });
  await rm(socketPath, { force: true });
  await listen(control, socketPath);
  await chmod(socketPath, 0o600);

  return control;
};

const closeServer = (server) => {
  server.closeAllConnections();
  return new Promise((resolve) => server.close(() => resolve()));
};

export const createPreviewGateway = async ({
  secret,
  socketPath,
  port = 3199,
  host = "0.0.0.0",
}) => {
  const expected = Buffer.from(secret);
  const agents = { http: new HttpAgent(AGENT_OPTIONS), https: new HttpsAgent(AGENT_OPTIONS) };
  const upgraded = new Set();
  const recorder = createPreloadRecorder();
  const warms = new Map();
  const server = createServer(
    SERVER_OPTIONS,
    forwardRequest({ secret: expected, agents, recorder, warms }),
  );

  server.on("upgrade", forwardUpgrade({ secret: expected, upgraded }));
  await listen(server, port, host);

  const control = socketPath === undefined ? undefined : await listenControl(socketPath, warms);
  const servers = control === undefined ? [server] : [server, control];

  return {
    port: server.address().port,
    close: async () => {
      for (const socket of upgraded) socket.destroy();
      agents.http.destroy();
      agents.https.destroy();
      await Promise.all(servers.map(closeServer));
    },
  };
};

const runCli = async () => {
  const secret = process.env.REINTERSECT_PREVIEW_SECRET ?? "";

  if (secret === "") {
    process.stderr.write("preview-gateway: REINTERSECT_PREVIEW_SECRET is required\n");
    process.exit(1);
  }

  const gateway = await createPreviewGateway({
    secret,
    socketPath: process.env.REINTERSECT_PREVIEW_GATEWAY_SOCKET || undefined,
  });
  const shutdown = () => gateway.close().then(() => process.exit(0));

  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
};

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await runCli();
}
