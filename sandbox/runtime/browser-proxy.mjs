import { execFile } from "node:child_process";
import { createHash, X509Certificate } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { request as httpRequest } from "node:http";
import { createServer, request as httpsRequest } from "node:https";
import { connect as netConnect } from "node:net";
import { connect as tlsConnect } from "node:tls";
import { promisify } from "node:util";

const execFilePromise = promisify(execFile);
const NOT_ROUTED_BODY = '{"error":"preview_not_routed"}';
const WAITING_BODY = '{"error":"waiting_for_server"}';
const REPLACED_HEADERS = new Set(["host", "x-forwarded-host", "x-forwarded-proto"]);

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

const hostOf = (request) => (request.headers.host ?? "").split(":")[0].toLowerCase();

const forwardedHeaders = (request, host) => ({
  ...Object.fromEntries(
    Object.entries(request.headers).filter(([name]) => !REPLACED_HEADERS.has(name)),
  ),
  host: request.headers.host ?? host,
  "x-forwarded-host": request.headers.host ?? host,
  "x-forwarded-proto": "https",
});

const rawRequestHead = (request, host) =>
  [
    `${request.method} ${request.url} HTTP/${request.httpVersion}`,
    ...Object.entries(forwardedHeaders(request, host)).flatMap(([name, value]) =>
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

const forwardRequest = (routes) => (request, response) => {
  const host = hostOf(request);
  const target = routes.get(host);

  if (target === undefined) {
    answerJson(response, 502, NOT_ROUTED_BODY);
    return;
  }

  const send = target.protocol === "https" ? httpsRequest : httpRequest;
  const upstream = send({
    host: "127.0.0.1",
    port: target.port,
    method: request.method,
    path: request.url,
    headers: forwardedHeaders(request, host),
    agent: false,
    ...(target.protocol === "https" ? { rejectUnauthorized: false, servername: host } : {}),
  });

  upstream.on("response", (upstreamResponse) => {
    response.writeHead(upstreamResponse.statusCode ?? 502, upstreamResponse.headers);
    response.flushHeaders();
    upstreamResponse.pipe(response);
  });
  upstream.on("error", () => answerJson(response, 503, WAITING_BODY));
  response.on("close", () => upstream.destroy());
  request.pipe(upstream);
};

const forwardUpgrade = (routes, upgraded) => (request, socket, head) => {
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

  upgraded.add(socket);
  upgraded.add(upstream);
  upstream.once(ready, () => {
    upstream.write(rawRequestHead(request, host));
    if (head.length > 0) upstream.write(head);
    socket.pipe(upstream);
    upstream.pipe(socket);
  });
  upstream.on("error", () => socket.destroy());
  socket.on("error", () => upstream.destroy());
  upstream.on("close", () => {
    upgraded.delete(upstream);
    socket.destroy();
  });
  socket.on("close", () => {
    upgraded.delete(socket);
    upstream.destroy();
  });
};

export const createPreviewProxy = async ({ key, cert }) => {
  const routes = new Map();
  const upgraded = new Set();
  const server = createServer({ key, cert }, forwardRequest(routes));

  server.on("upgrade", forwardUpgrade(routes, upgraded));
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));

  return {
    port: server.address().port,
    route: (host, target) => {
      routes.set(host.toLowerCase(), {
        port: Number(target.port),
        protocol: target.protocol ?? "http",
      });
    },
    close: () => {
      server.closeAllConnections();
      for (const socket of upgraded) socket.destroy();
      return new Promise((resolve) => server.close(() => resolve()));
    },
  };
};
