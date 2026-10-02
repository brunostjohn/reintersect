import type { IncomingHttpHeaders, Server, ServerResponse } from "node:http";
import type { ClientHttp2Session, IncomingHttpStatusHeader } from "node:http2";
import type { Socket } from "node:net";
import type { TLSSocket } from "node:tls";
import { createHash } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { connect as connectHttp2 } from "node:http2";
import { Agent as HttpsAgent, request as httpsRequest } from "node:https";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

interface ProxyTarget {
  readonly port: number;
  readonly protocol?: "http" | "https";
}

interface PreviewProxy {
  readonly port: number;
  readonly route: (host: string, target: ProxyTarget) => void;
  readonly close: () => Promise<void>;
}

interface ProxyCertificate {
  readonly key: Buffer;
  readonly cert: Buffer;
  readonly pin: string;
}

interface BrowserProxyModule {
  readonly generateProxyCertificate: (options: {
    readonly dir: string;
    readonly root: string;
  }) => Promise<ProxyCertificate>;
  readonly createPreviewProxy: (options: {
    readonly key: Buffer;
    readonly cert: Buffer;
  }) => Promise<PreviewProxy>;
}

interface ProxiedResponse {
  readonly status: number;
  readonly body: string;
}

interface Http2Response extends ProxiedResponse {
  readonly headers: IncomingHttpHeaders & IncomingHttpStatusHeader;
  readonly arrivals: ReadonlyArray<number>;
}

interface Http2RequestOptions {
  readonly path: string;
  readonly authority?: string;
  readonly method?: string;
}

interface UpstreamRequest {
  readonly headers: IncomingHttpHeaders;
  readonly socket: Socket;
}

interface WebSocketEcho {
  readonly alpnProtocol: TLSSocket["alpnProtocol"];
  readonly echo: string;
}

const ROOT = "previews.test";
const HOST = `3000-app.${ROOT}`;
const DOWN_HOST = `5000-down.${ROOT}`;
const ONE_SHOT_HOST = `5100-oneshot.${ROOT}`;
const WAITING_BODY = '{"error":"waiting_for_server"}';
const CONCURRENT_REQUESTS = 50;
const WEBSOCKET_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
const TEXT_FRAME = 0x81;
const MASK_BIT = 0x80;
const ZERO_MASKED_HEADER_BYTES = 6;
const packaged = createRequire(import.meta.url);
const proxyModuleUrl = pathToFileURL(
  packaged.resolve("@reintersect/sandbox-image/runtime/browser-proxy.mjs"),
).href;
const http1OnlyAgent = new HttpsAgent({ ALPNProtocols: ["http/1.1"], rejectUnauthorized: false });

const upstreamRequests: Array<UpstreamRequest> = [];
const upstreamConnections: Array<Socket> = [];
const upgradedSockets = new Set<Socket>();
const oneShotRequests: Array<string> = [];
const oneShotConnections: Array<Socket> = [];
const oneShotServed = new WeakSet<Socket>();
const releasable: Array<ServerResponse> = [];

const upstreamServer = createServer((request, response) => {
  upstreamRequests.push({ headers: request.headers, socket: request.socket });
  if (request.url === "/hold") {
    response.writeHead(200, { "content-type": "text/event-stream" });
    response.flushHeaders();
    return;
  }
  if (request.url === "/release-later") {
    response.writeHead(200, { "content-type": "text/plain" });
    response.flushHeaders();
    releasable.push(response);
    return;
  }
  if (request.url !== "/events") {
    response.writeHead(200, { "content-type": "text/plain" });
    response.end("hello");
    return;
  }

  response.writeHead(200, { "content-type": "text/event-stream" });
  response.flushHeaders();
  for (const frame of [1, 2, 3]) {
    setTimeout(() => response.write(`data: tick ${frame}\n\n`), frame * 150);
  }
  setTimeout(() => response.end(), 900);
});

const oneShotServer = createServer((request, response) => {
  oneShotRequests.push(`${request.method} ${request.url}`);
  if (oneShotServed.has(request.socket)) {
    request.socket.destroy();
    return;
  }

  oneShotServed.add(request.socket);
  response.writeHead(200, { "content-type": "text/plain" });
  response.end(`served ${request.method} ${request.url}`);
});

upstreamServer.on("connection", (socket: Socket) => upstreamConnections.push(socket));
oneShotServer.on("connection", (socket: Socket) => oneShotConnections.push(socket));
upstreamServer.on("upgrade", (request, socket: Socket) => {
  const accept = createHash("sha1")
    .update(`${request.headers["sec-websocket-key"]}${WEBSOCKET_GUID}`)
    .digest("base64");

  upgradedSockets.add(socket);
  socket.write(
    `HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`,
  );
  socket.on("data", (frame: Buffer) => {
    const payload = frame.subarray(
      ZERO_MASKED_HEADER_BYTES,
      ZERO_MASKED_HEADER_BYTES + frame[1] - MASK_BIT,
    );
    const reply = Buffer.from(`echo:${payload.toString()}`);

    socket.write(Buffer.concat([Buffer.from([TEXT_FRAME, reply.length]), reply]));
  });
});

const listen = (server: Server) =>
  new Promise<number>((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();

      resolve(typeof address === "object" && address !== null ? address.port : 0);
    });
  });

const state: {
  proxy?: PreviewProxy;
  dir?: string;
  startProxy?: () => Promise<PreviewProxy>;
} = {};

const proxyRequest = (host: string, path: string, onChunk?: (chunk: string) => void) =>
  new Promise<ProxiedResponse>((resolve, reject) => {
    const request = httpsRequest(
      {
        host: "127.0.0.1",
        port: state.proxy?.port,
        path,
        servername: host,
        headers: { host },
        rejectUnauthorized: false,
      },
      (response) => {
        const chunks: Array<string> = [];

        response.setEncoding("utf8");
        response.on("data", (chunk: string) => {
          chunks.push(chunk);
          onChunk?.(chunk);
        });
        response.on("end", () =>
          resolve({ status: response.statusCode ?? 0, body: chunks.join("") }),
        );
      },
    );

    request.on("error", reject);
    request.end();
  });

const connectProxy = (port?: number) =>
  new Promise<ClientHttp2Session>((resolve, reject) => {
    const session = connectHttp2(`https://127.0.0.1:${port}`, {
      servername: HOST,
      rejectUnauthorized: false,
    });

    session.on("error", reject);
    session.once("connect", () => resolve(session));
  });

const http2Request = (
  session: ClientHttp2Session,
  { path, authority = HOST, method = "GET" }: Http2RequestOptions,
) =>
  new Promise<Http2Response>((resolve, reject) => {
    const startedAt = Date.now();
    const stream = session.request(
      { ":method": method, ":path": path, ":authority": authority },
      { endStream: true },
    );
    const chunks: Array<string> = [];
    const arrivals: Array<number> = [];

    stream.setEncoding("utf8");
    stream.on("data", (chunk: string) => {
      chunks.push(chunk);
      arrivals.push(Date.now() - startedAt);
    });
    stream.on("response", (headers) => {
      stream.on("end", () =>
        resolve({ status: headers[":status"] ?? 0, headers, body: chunks.join(""), arrivals }),
      );
    });
    stream.on("error", reject);
  });

const zeroMaskedTextFrame = (text: string) => {
  const payload = Buffer.from(text);

  return Buffer.concat([
    Buffer.from([TEXT_FRAME, MASK_BIT + payload.length]),
    Buffer.alloc(4),
    payload,
  ]);
};

const websocketEcho = (text: string) =>
  new Promise<WebSocketEcho>((resolve, reject) => {
    const request = httpsRequest({
      host: "127.0.0.1",
      port: state.proxy?.port,
      path: "/ws",
      servername: HOST,
      agent: http1OnlyAgent,
      headers: {
        host: HOST,
        connection: "Upgrade",
        upgrade: "websocket",
        "sec-websocket-version": "13",
        "sec-websocket-key": Buffer.from("reintersect-key!").toString("base64"),
      },
    });

    request.on("upgrade", (_response, socket: TLSSocket) => {
      socket.once("data", (frame: Buffer) => {
        resolve({
          alpnProtocol: socket.alpnProtocol,
          echo: frame.subarray(2, 2 + frame[1]).toString(),
        });
        socket.destroy();
      });
      socket.write(zeroMaskedTextFrame(text));
    });
    request.on("error", reject);
    request.end();
  });

beforeAll(async () => {
  const proxyModule: BrowserProxyModule = await import(proxyModuleUrl);
  const dir = await mkdtemp(join(tmpdir(), "reintersect-browser-proxy-"));
  const certificate = await proxyModule.generateProxyCertificate({ dir, root: ROOT });
  const upstreamPort = await listen(upstreamServer);
  const oneShotPort = await listen(oneShotServer);
  const closedServer = createServer();
  const downPort = await listen(closedServer);
  const startProxy = async () => {
    const proxy = await proxyModule.createPreviewProxy(certificate);

    proxy.route(HOST, { port: upstreamPort, protocol: "http" });
    proxy.route(DOWN_HOST, { port: downPort, protocol: "http" });
    proxy.route(ONE_SHOT_HOST, { port: oneShotPort, protocol: "http" });
    return proxy;
  };

  await new Promise((resolve) => closedServer.close(resolve));
  Object.assign(state, { proxy: await startProxy(), dir, startProxy });
});

afterAll(async () => {
  await state.proxy?.close();
  http1OnlyAgent.destroy();
  for (const socket of upgradedSockets) socket.destroy();
  for (const server of [upstreamServer, oneShotServer]) {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
  if (state.dir !== undefined) await rm(state.dir, { recursive: true, force: true });
});

describe("browser preview proxy", () => {
  it("forwards the public host and scheme to the upstream", async () => {
    const response = await proxyRequest(HOST, "/");
    const headers = upstreamRequests.at(-1)?.headers;

    expect(response).toEqual({ status: 200, body: "hello" });
    expect(headers?.host).toBe(HOST);
    expect(headers?.["x-forwarded-host"]).toBe(HOST);
    expect(headers?.["x-forwarded-proto"]).toBe("https");
  });

  it("reuses one upstream connection across sequential requests", async () => {
    const connectionsBefore = upstreamConnections.length;

    await proxyRequest(HOST, "/");
    await proxyRequest(HOST, "/");

    expect(upstreamRequests.at(-1)?.socket).toBe(upstreamRequests.at(-2)?.socket);
    expect(upstreamConnections.length - connectionsBefore).toBeLessThanOrEqual(1);
  });

  it("streams server-sent events before the upstream closes", async () => {
    const arrivals: Array<number> = [];
    const startedAt = Date.now();
    const response = await proxyRequest(HOST, "/events", () =>
      arrivals.push(Date.now() - startedAt),
    );

    expect(response.body).toBe("data: tick 1\n\ndata: tick 2\n\ndata: tick 3\n\n");
    expect(arrivals.length).toBeGreaterThanOrEqual(3);
    expect(arrivals[0]).toBeLessThan(600);
  });

  it("pipes HTTP/1.1 WebSocket upgrades to the upstream", async () => {
    await expect(websocketEcho("ping")).resolves.toEqual({
      alpnProtocol: "http/1.1",
      echo: "echo:ping",
    });
  });

  it("answers 502 for an unrouted host", async () => {
    await expect(proxyRequest(`4000-other.${ROOT}`, "/")).resolves.toEqual({
      status: 502,
      body: '{"error":"preview_not_routed"}',
    });
  });

  it("negotiates HTTP/2 and routes by the request authority", async () => {
    const session = await connectProxy(state.proxy?.port);
    const response = await http2Request(session, { path: "/" });
    const headers = upstreamRequests.at(-1)?.headers ?? {};

    session.close();
    expect(session.alpnProtocol).toBe("h2");
    expect(response).toMatchObject({ status: 200, body: "hello" });
    expect(headers.host).toBe(HOST);
    expect(headers["x-forwarded-host"]).toBe(HOST);
    expect(headers["x-forwarded-proto"]).toBe("https");
    expect(Object.keys(headers).filter((name) => name.startsWith(":"))).toEqual([]);
  });

  it("drops connection-specific upstream headers from HTTP/2 responses", async () => {
    const session = await connectProxy(state.proxy?.port);
    const response = await http2Request(session, { path: "/" });

    session.close();
    expect(response.headers["content-type"]).toBe("text/plain");
    expect(response.headers.connection).toBeUndefined();
    expect(response.headers["keep-alive"]).toBeUndefined();
    expect(response.headers["transfer-encoding"]).toBeUndefined();
  });

  it("streams server-sent events over HTTP/2 as separate chunks", async () => {
    const session = await connectProxy(state.proxy?.port);
    const response = await http2Request(session, { path: "/events" });

    session.close();
    expect(response.body).toBe("data: tick 1\n\ndata: tick 2\n\ndata: tick 3\n\n");
    expect(response.arrivals.length).toBeGreaterThanOrEqual(3);
    expect(response.arrivals[0]).toBeLessThan(600);
    expect(Math.max(...response.arrivals) - Math.min(...response.arrivals)).toBeGreaterThanOrEqual(
      150,
    );
  });

  it("serves many concurrent requests on one HTTP/2 session", async () => {
    const session = await connectProxy(state.proxy?.port);
    const responses = await Promise.all(
      Array.from({ length: CONCURRENT_REQUESTS }, () => http2Request(session, { path: "/" })),
    );

    session.close();
    expect(responses.map(({ status, body }) => ({ status, body }))).toEqual(
      Array.from({ length: CONCURRENT_REQUESTS }, () => ({ status: 200, body: "hello" })),
    );
  });

  it("keeps more than 64 upstream requests open at once", async () => {
    const session = await connectProxy(state.proxy?.port);
    const requests = Array.from({ length: 65 }, () =>
      http2Request(session, { path: "/release-later" }),
    );

    await vi.waitFor(() => expect(releasable).toHaveLength(65), { timeout: 5000, interval: 20 });
    for (const response of releasable.splice(0)) response.end("released");

    const responses = await Promise.all(requests);

    session.close();
    expect(responses.map(({ status, body }) => ({ status, body }))).toEqual(
      Array.from({ length: 65 }, () => ({ status: 200, body: "released" })),
    );
  });

  it("answers JSON errors over HTTP/2 for unrouted and unreachable hosts", async () => {
    const session = await connectProxy(state.proxy?.port);
    const unrouted = await http2Request(session, { path: "/", authority: `4000-other.${ROOT}` });
    const unreachable = await http2Request(session, { path: "/", authority: DOWN_HOST });

    session.close();
    expect(unrouted).toMatchObject({ status: 502, body: '{"error":"preview_not_routed"}' });
    expect(unreachable).toMatchObject({ status: 503, body: WAITING_BODY });
    expect(unreachable.headers["retry-after"]).toBe("2");
  });

  it("replays a GET once when its reused upstream socket was already closed", async () => {
    const session = await connectProxy(state.proxy?.port);
    const before = oneShotRequests.length;
    const connectionsBefore = oneShotConnections.length;
    const first = await http2Request(session, { path: "/first", authority: ONE_SHOT_HOST });
    const second = await http2Request(session, { path: "/second", authority: ONE_SHOT_HOST });

    session.close();
    expect([first.status, second.status]).toEqual([200, 200]);
    expect(second.body).toBe("served GET /second");
    expect(oneShotRequests.slice(before)).toEqual(["GET /first", "GET /second", "GET /second"]);
    expect(oneShotConnections.length - connectionsBefore).toBe(2);
  });

  it("answers waiting_for_server without replaying a POST on a closed reused socket", async () => {
    const session = await connectProxy(state.proxy?.port);

    await http2Request(session, { path: "/prime", authority: ONE_SHOT_HOST });

    const before = oneShotRequests.length;
    const connectionsBefore = oneShotConnections.length;
    const response = await http2Request(session, {
      path: "/post",
      authority: ONE_SHOT_HOST,
      method: "POST",
    });

    session.close();
    expect(response).toMatchObject({ status: 503, body: WAITING_BODY });
    expect(oneShotRequests.slice(before)).toEqual(["POST /post"]);
    expect(oneShotConnections.length).toBe(connectionsBefore);
  });

  it("tears down in-flight HTTP/2 streams on close", async () => {
    const proxy = await state.startProxy?.();
    const session = await connectProxy(proxy?.port);
    const stream = session.request({ ":path": "/hold", ":authority": HOST });
    const sessionClosed = new Promise((resolve) => session.once("close", resolve));
    const streamClosed = new Promise((resolve) => {
      stream.once("close", resolve);
      stream.once("error", resolve);
    });

    stream.resume();
    await new Promise((resolve) => stream.once("response", resolve));
    await proxy?.close();
    await Promise.all([sessionClosed, streamClosed]);
    expect(session.destroyed).toBe(true);
  });
});
