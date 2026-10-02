import { execFile } from "node:child_process";
import { createHash, X509Certificate } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { Agent as HttpAgent, request as httpRequest } from "node:http";
import { createSecureServer } from "node:http2";
import { Agent as HttpsAgent, request as httpsRequest } from "node:https";
import { connect as netConnect } from "node:net";
import { connect as tlsConnect } from "node:tls";
import { promisify } from "node:util";

const execFilePromise = promisify(execFile);
const NOT_ROUTED_BODY = '{"error":"preview_not_routed"}';
const WAITING_BODY = '{"error":"waiting_for_server"}';
const UPSTREAM_AGENT_OPTIONS = { keepAlive: true, maxFreeSockets: 64 };
const REPLAYABLE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
const REPLACED_HEADERS = new Set(["host", "x-forwarded-host", "x-forwarded-proto"]);
const CONNECTION_HEADERS = new Set([
  "connection",
  "keep-alive",
  "proxy-connection",
  "transfer-encoding",
  "upgrade",
]);

export const generateProxyCertificate = async ({ dir, root }) => {
  const keyPath = `${dir}/key.pem`;
  const certPath = `${dir}/cert.pem`;

  await mkdir(dir, { recursive: true, mode: 0o700 });
  await execFilePromise("openssl", [
    "req",
    "-x509",
    "-newkey",
    "ec",
    "-pkeyopt",
    "ec_paramgen_curve:prime256v1",
    "-nodes",
    "-keyout",
    keyPath,
    "-out",
    certPath,
    "-days",
    "30",
    "-subj",
    `/CN=*.${root}`,
    "-addext",
    `subjectAltName=DNS:*.${root}`,
  ]);

  const [key, cert] = await Promise.all([readFile(keyPath), readFile(certPath)]);
  const spki = new X509Certificate(cert).publicKey.export({ type: "spki", format: "der" });
  const pin = createHash("sha256").update(spki).digest("base64");

  await writeFile(`${dir}/pin.txt`, `${pin}\n`, { mode: 0o600 });

  return { key, cert, pin, keyPath, certPath };
};

const authorityOf = (request) => request.headers[":authority"] ?? request.headers.host ?? "";

const hostOf = (request) => authorityOf(request).split(":")[0].toLowerCase();

const forwardedHeaders = (request) => ({
  ...Object.fromEntries(
    Object.entries(request.headers).filter(
      ([name]) => !name.startsWith(":") && !REPLACED_HEADERS.has(name),
    ),
  ),
  host: authorityOf(request),
  "x-forwarded-host": authorityOf(request),
  "x-forwarded-proto": "https",
});

const responseHeaders = (headers) =>
  Object.fromEntries(Object.entries(headers).filter(([name]) => !CONNECTION_HEADERS.has(name)));

const rawRequestHead = (request) =>
  [
    `${request.method} ${request.url} HTTP/${request.httpVersion}`,
    ...Object.entries(forwardedHeaders(request)).flatMap(([name, value]) =>
      Array.isArray(value) ? value.map((item) => `${name}: ${item}`) : [`${name}: ${value}`],
    ),
    "",
    "",
  ].join("\r\n");

const rawResponse = (status, body) =>
  `HTTP/1.1 ${status}\r\ncontent-type: application/json\r\ncontent-length: ${body.length}\r\nconnection: close\r\n\r\n${body}`;

const answerJson = (response, status, body) => {
  if (response.headersSent) {
    response.destroy();
    return;
  }

  response.writeHead(status, {
    "content-type": "application/json",
    "cache-control": "private, no-store",
    ...(status === 503 ? { "retry-after": "2" } : {}),
  });
  response.end(body);
};

const isReplayable = (request) =>
  REPLAYABLE_METHODS.has(request.method) &&
  request.headers["transfer-encoding"] === undefined &&
  (request.headers["content-length"] ?? "0") === "0";

const track = (sockets, socket) => {
  sockets.add(socket);
  socket.once("close", () => sockets.delete(socket));
};

const forwardRequest = (routes, upstreams) => (request, response) => {
  const host = hostOf(request);
  const target = routes.get(host);

  if (target === undefined) {
    answerJson(response, 502, NOT_ROUTED_BODY);
    return;
  }

  const { send, agent } = upstreams[target.protocol];
  const options = {
    host: "127.0.0.1",
    port: target.port,
    method: request.method,
    path: request.url,
    headers: forwardedHeaders(request),
    agent,
    ...(target.protocol === "https" ? { servername: host } : {}),
  };
  const client = { closed: false };
  const attempt = (replayable) => {
    const upstream = send(options);

    upstream.on("response", (upstreamResponse) => {
      response.writeHead(
        upstreamResponse.statusCode ?? 502,
        responseHeaders(upstreamResponse.headers),
      );
      response.flushHeaders();
      upstreamResponse.pipe(response);
    });
    upstream.on("error", () => {
      if (replayable && upstream.reusedSocket && !client.closed) {
        attempt(false).end();
        return;
      }

      answerJson(response, 503, WAITING_BODY);
    });
    response.on("close", () => upstream.destroy());

    return upstream;
  };

  response.on("close", () => {
    client.closed = true;
  });
  request.pipe(attempt(isReplayable(request)));
};

const forwardUpgrade = (routes, sockets) => (request, socket, head) => {
  const host = hostOf(request);
  const target = routes.get(host);

  if (target === undefined) {
    socket.end(rawResponse("502 Bad Gateway", NOT_ROUTED_BODY));
    return;
  }

  const upstream =
    target.protocol === "https"
      ? tlsConnect({
          host: "127.0.0.1",
          port: target.port,
          servername: host,
          rejectUnauthorized: false,
        })
      : netConnect(target.port, "127.0.0.1");
  const ready = target.protocol === "https" ? "secureConnect" : "connect";

  track(sockets, upstream);
  upstream.once(ready, () => {
    upstream.write(rawRequestHead(request));
    if (head.length > 0) upstream.write(head);
    socket.pipe(upstream);
    upstream.pipe(socket);
  });
  upstream.on("error", () => socket.destroy());
  socket.on("error", () => upstream.destroy());
  upstream.on("close", () => socket.destroy());
  socket.on("close", () => upstream.destroy());
};

export const createPreviewProxy = async ({ key, cert }) => {
  const routes = new Map();
  const sockets = new Set();
  const upstreams = {
    http: { send: httpRequest, agent: new HttpAgent(UPSTREAM_AGENT_OPTIONS) },
    https: {
      send: httpsRequest,
      agent: new HttpsAgent({ ...UPSTREAM_AGENT_OPTIONS, rejectUnauthorized: false }),
    },
  };
  const server = createSecureServer(
    { key, cert, allowHTTP1: true },
    forwardRequest(routes, upstreams),
  );

  server.on("connection", (socket) => track(sockets, socket));
  server.on("upgrade", forwardUpgrade(routes, sockets));
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));

  return {
    port: server.address().port,
    route: (host, target) => {
      routes.set(host.toLowerCase(), {
        port: Number(target.port),
        protocol: target.protocol === "https" ? "https" : "http",
      });
    },
    close: () => {
      for (const socket of sockets) socket.destroy();
      for (const { agent } of Object.values(upstreams)) agent.destroy();
      return new Promise((resolve) => server.close(() => resolve()));
    },
  };
};
