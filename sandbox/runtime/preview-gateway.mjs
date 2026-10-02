import { timingSafeEqual } from "node:crypto";
import { once } from "node:events";
import { createServer, Agent as HttpAgent, request as httpRequest } from "node:http";
import { Agent as HttpsAgent, request as httpsRequest } from "node:https";
import { connect as netConnect } from "node:net";
import { pipeline } from "node:stream";
import { connect as tlsConnect } from "node:tls";
import { pathToFileURL } from "node:url";
import { createWarmControl } from "./preview-control.mjs";
import { createPreloadRecorder, openPreloadExchange } from "./preview-preload.mjs";

const PORT_PATTERN =
  /^(102[4-9]|10[3-9][0-9]|1[1-9][0-9]{2}|[2-9][0-9]{3}|[1-5][0-9]{4}|6[0-4][0-9]{3}|65[0-4][0-9]{2}|655[0-2][0-9]|6553[0-5])$/;
const RESERVED_PORTS = new Set(["2019", "2375", "2376", "3198", "3199"]);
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
const REPLAYABLE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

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

const isReplayable = (request) =>
  REPLAYABLE_METHODS.has(request.method) &&
  request.headers["transfer-encoding"] === undefined &&
  (request.headers["content-length"] ?? "0") === "0";

const forwardRequest =
  ({ secret, agents, recorder, warming }) =>
  (request, response) => {
    const target = authorizedTarget(request.headers, secret);

    if (target === undefined) {
      response.writeHead(403, { "content-length": "0" }).end();
      return;
    }

    if (request.headers["sec-fetch-dest"] === "document") {
      warming.warmIfCold({ port: target.port, protocol: target.protocol, host: target.host });
    }

    const preload = openPreloadExchange({ recorder, request, port: target.port });
    const send = target.protocol === "https" ? httpsRequest : httpRequest;
    const startedAt = performance.now();
    const options = {
      host: "127.0.0.1",
      port: target.port,
      method: request.method,
      path: request.url,
      headers: preload.forwardHeaders(upstreamHeaders(request, target)),
      agent: agents[target.protocol],
      ...(target.protocol === "https"
        ? { rejectUnauthorized: false, servername: target.servername }
        : {}),
    };
    const attempt = (replayable) => {
      const upstream = send(options);

      upstream.on("response", (upstreamResponse) => {
        const headers = responseHeaders(upstreamResponse, performance.now() - startedAt);

        if (preload.respond({ response, upstreamResponse, headers })) return;

        response.writeHead(upstreamResponse.statusCode ?? 502, headers);
        response.flushHeaders();
        pipeline(upstreamResponse, response, () => undefined);
      });
      upstream.on("error", () => {
        if (replayable && upstream.reusedSocket && !response.destroyed) {
          attempt(false).end();
          return;
        }

        answerUnavailable(response);
      });
      response.on("close", () => upstream.destroy());

      return upstream;
    };

    request.pipe(attempt(isReplayable(request)));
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
  const warming = createWarmControl({ validTarget });
  const server = createServer(
    SERVER_OPTIONS,
    forwardRequest({ secret: expected, agents, recorder, warming }),
  );

  server.on("upgrade", forwardUpgrade({ secret: expected, upgraded }));
  server.listen(port, host);
  await once(server, "listening");

  const control = socketPath === undefined ? undefined : await warming.listen(socketPath);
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
