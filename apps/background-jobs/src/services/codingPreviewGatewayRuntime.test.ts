import type { IncomingHttpHeaders, IncomingMessage, Server, ServerResponse } from "node:http";
import type { Socket } from "node:net";
import { createHash } from "node:crypto";
import { mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { createServer, request as httpRequest } from "node:http";
import { createServer as createHttpsServer } from "node:https";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

interface PreviewGateway {
  readonly port: number;
  readonly close: () => Promise<void>;
}

interface PreviewGatewayOptions {
  readonly secret: string;
  readonly socketPath?: string;
  readonly port?: number;
  readonly host?: string;
}

interface PreviewGatewayModule {
  readonly createPreviewGateway: (options: PreviewGatewayOptions) => Promise<PreviewGateway>;
}

interface BrowserProxyModule {
  readonly generateProxyCertificate: (options: {
    readonly dir: string;
    readonly root: string;
  }) => Promise<{ readonly key: Buffer; readonly cert: Buffer }>;
}

interface GatewayResponse {
  readonly status: number;
  readonly headers: IncomingHttpHeaders;
  readonly body: string;
  readonly arrivals: ReadonlyArray<number>;
}

interface EchoedRequest {
  readonly method: string;
  readonly headers: IncomingHttpHeaders;
  readonly body: string;
  readonly servername?: string;
}

type PreviewHeaders = Readonly<Record<string, string | undefined>>;

interface GatewayRequestOptions {
  readonly path: string;
  readonly headers: PreviewHeaders;
  readonly method?: string;
  readonly body?: ReadonlyArray<string>;
}

interface ViewerRequestOptions {
  readonly path: string;
  readonly viewer?: string;
  readonly destination: string;
  readonly mode?: string;
  readonly headers?: PreviewHeaders;
}

interface ControlRequestOptions {
  readonly path: string;
  readonly method?: string;
  readonly body?: string;
  readonly socketPath?: string;
}

interface PreloadRoute {
  readonly status?: number;
  readonly headers?: Readonly<Record<string, string>>;
  readonly chunks?: ReadonlyArray<string>;
  readonly pauseMs?: number;
  readonly tail?: string;
}

interface WarmStatus {
  readonly state: "running" | "done" | "failed";
  readonly modules: number;
  readonly ms: number;
}

interface GatewayStatus {
  readonly warms: Readonly<Record<string, WarmStatus>>;
}

const SECRET = "preview-secret-0123456789abcdef";
const HOST = "4173-feature-acme-a1b2c3.previews.test";
const WAITING_BODY = '{"error":"waiting_for_server"}';
const WEBSOCKET_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
const TEXT_FRAME = 0x81;
const MASK_BIT = 0x80;
const ZERO_MASKED_HEADER_BYTES = 6;
const VIEWER_HEADER = "x-reintersect-preview-viewer";
const HTML_TYPE = "text/html; charset=utf-8";
const JS_TYPE = "text/javascript";
const PAGE = "<!doctype html><html><head><title>preview</title></head><body></body></html>";
const PAGE_ETAG = 'W/"page-v1"';
const LARGE_PAGE = [PAGE, ...Array.from({ length: 5 }, () => "x".repeat(512 * 1024))];
const LARGE_BODY = LARGE_PAGE.join("");
const SSR_HEAD = "<!doctype html><html><head><title>ssr</title></head>";
const SSR_BODY = "<body>streamed</body></html>";
const LATE_HEAD = [
  "<!doctype html><html><head><title>late</title>",
  `<!--${"x".repeat(300 * 1024)}-->`,
];
const LATE_TAIL = "</head><body></body></html>";
const NAVIGATION = { destination: "document", mode: "navigate" } as const;
const MODULE_FETCH = { destination: "script", mode: "cors" } as const;
const CLASSIC_FETCH = { destination: "script", mode: "no-cors" } as const;
const PRELOAD_ROUTES: Readonly<Record<string, PreloadRoute>> = {
  "/src/main.ts": { headers: { "content-type": JS_TYPE }, chunks: ["export {};"] },
  "/src/dep.js?v=1": { status: 304 },
  "/src/data.json": { headers: { "content-type": "application/json" }, chunks: ["{}"] },
  "/src/missing.ts": { status: 404, headers: { "content-type": JS_TYPE }, chunks: ["missing"] },
  "/src/fetched.ts": { headers: { "content-type": JS_TYPE }, chunks: ["export {};"] },
  "/src/classic.js": { headers: { "content-type": JS_TYPE }, chunks: ["window.classic = 1;"] },
  "/gzip": { headers: { "content-type": HTML_TYPE, "content-encoding": "gzip" }, chunks: [PAGE] },
  "/nonce": {
    headers: { "content-type": HTML_TYPE, "content-security-policy": "script-src 'nonce-r4nd0m'" },
    chunks: [PAGE],
  },
  "/large": { headers: { "content-type": HTML_TYPE }, chunks: LARGE_PAGE },
  "/ssr": {
    headers: { "content-type": HTML_TYPE },
    chunks: [SSR_HEAD],
    pauseMs: 400,
    tail: SSR_BODY,
  },
  "/late-head": {
    headers: { "content-type": HTML_TYPE },
    chunks: LATE_HEAD,
    pauseMs: 50,
    tail: LATE_TAIL,
  },
};
const VITE_MODULES: Readonly<Record<string, string>> = {
  "/@vite/client": "export const createHotContext = () => ({});",
  "/src/main.ts": 'import "/src/dep.ts";',
  "/src/dep.ts": "export const ready = true;",
};
const VITE_PAGE =
  '<!doctype html><html><head><script type="module" src="/@vite/client"></script>' +
  '<script type="module" src="/src/main.ts"></script></head><body></body></html>';
const packaged = createRequire(import.meta.url);
const runtimeUrl = (file: string) =>
  pathToFileURL(packaged.resolve(`@reintersect/sandbox-image/runtime/${file}`)).href;

const received: Array<IncomingHttpHeaders> = [];
const preloadReceived: Array<IncomingHttpHeaders> = [];
const viteReceived: Array<string> = [];
const autoViteReceived: Array<string> = [];
const held: Array<ServerResponse> = [];
const oneShotRequests: Array<string> = [];
const oneShotConnections: Array<Socket> = [];
const oneShotServed = new WeakSet<Socket>();
const reusedConnections: Array<Socket> = [];
const upgradedSockets = new Set<Socket>();
const ports = {
  http: 0,
  https: 0,
  reuse: 0,
  closed: 0,
  preload: 0,
  vite: 0,
  slowVite: 0,
  autoVite: 0,
  oneShot: 0,
};
const state: {
  module?: PreviewGatewayModule;
  gateway?: PreviewGateway;
  httpsUpstream?: Server;
  dir?: string;
} = {};

const upstreamApp = (request: IncomingMessage, response: ServerResponse) => {
  received.push(request.headers);
  if (request.url === "/events") {
    response.writeHead(200, { "content-type": "text/event-stream" });
    response.flushHeaders();
    for (const frame of [1, 2, 3]) {
      setTimeout(() => response.write(`data: tick ${frame}\n\n`), frame * 150);
    }
    setTimeout(() => response.end(), 600);
    return;
  }
  if (request.url === "/timed") {
    response.writeHead(200, {
      "server-timing": "app;dur=12",
      "proxy-authenticate": 'Basic realm="app"',
    });
    response.end("timed");
    return;
  }
  if (request.url === "/hold") {
    response.writeHead(200, { "content-type": "text/plain" });
    response.flushHeaders();
    held.push(response);
    return;
  }

  const chunks: Array<Buffer> = [];

  request.on("data", (chunk: Buffer) => chunks.push(chunk));
  request.on("end", () => {
    response.writeHead(200, { "content-type": "application/json" });
    response.end(
      JSON.stringify({
        method: request.method,
        headers: request.headers,
        body: Buffer.concat(chunks).toString(),
        servername: "servername" in request.socket ? request.socket.servername : undefined,
      }),
    );
  });
};

const preloadApp = (request: IncomingMessage, response: ServerResponse) => {
  const route = PRELOAD_ROUTES[request.url ?? ""];

  preloadReceived.push(request.headers);
  if (route !== undefined) {
    response.writeHead(route.status ?? 200, route.headers);
    for (const chunk of route.chunks ?? []) response.write(chunk);
    setTimeout(() => response.end(route.tail ?? ""), route.pauseMs ?? 0);
    return;
  }
  if (request.headers["if-none-match"] === PAGE_ETAG) {
    response.writeHead(304, { etag: PAGE_ETAG }).end();
    return;
  }

  response.writeHead(200, {
    "content-type": HTML_TYPE,
    "content-length": String(Buffer.byteLength(PAGE)),
    etag: PAGE_ETAG,
  });
  response.end(PAGE);
};

const viteApp =
  (seen: Array<string>, pageDelayMs: number) =>
  (request: IncomingMessage, response: ServerResponse) => {
    const source = VITE_MODULES[request.url ?? ""];

    seen.push(request.url ?? "");
    if (source !== undefined) {
      response.writeHead(200, { "content-type": JS_TYPE });
      response.end(source);
      return;
    }

    setTimeout(() => {
      response.writeHead(200, { "content-type": HTML_TYPE });
      response.end(VITE_PAGE);
    }, pageDelayMs);
  };

const oneShotApp = (request: IncomingMessage, response: ServerResponse) => {
  oneShotRequests.push(`${request.method} ${request.url}`);
  if (oneShotServed.has(request.socket)) {
    request.socket.destroy();
    return;
  }

  oneShotServed.add(request.socket);
  response.writeHead(200, { "content-type": "text/plain" });
  response.end(`served ${request.method} ${request.url}`);
};

const httpUpstream = createServer(upstreamApp);
const reuseUpstream = createServer(upstreamApp);
const preloadUpstream = createServer(preloadApp);
const viteUpstream = createServer(viteApp(viteReceived, 0));
const slowViteUpstream = createServer(viteApp([], 300));
const autoViteUpstream = createServer(viteApp(autoViteReceived, 200));
const oneShotUpstream = createServer(oneShotApp);

httpUpstream.on("upgrade", (request: IncomingMessage, socket: Socket) => {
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
reuseUpstream.on("connection", (socket: Socket) => reusedConnections.push(socket));
oneShotUpstream.on("connection", (socket: Socket) => oneShotConnections.push(socket));

const listen = (server: Server) =>
  new Promise<number>((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();

      resolve(typeof address === "object" && address !== null ? address.port : 0);
    });
  });

const closeServer = (server: Server) => {
  server.closeAllConnections();
  return new Promise((resolve) => server.close(resolve));
};

const previewHeaders = (port: number, overrides: PreviewHeaders = {}): PreviewHeaders => ({
  "x-reintersect-preview-secret": SECRET,
  "x-reintersect-preview-port": String(port),
  "x-reintersect-preview-host": HOST,
  "x-reintersect-preview-protocol": "http",
  "x-forwarded-proto": "https",
  ...overrides,
});

const definedHeaders = (headers: PreviewHeaders) =>
  Object.fromEntries(
    Object.entries(headers).filter((entry): entry is [string, string] => entry[1] !== undefined),
  );

const collect = (response: IncomingMessage, startedAt: number) =>
  new Promise<GatewayResponse>((resolve, reject) => {
    const chunks: Array<string> = [];
    const arrivals: Array<number> = [];

    response.setEncoding("utf8");
    response.on("data", (chunk: string) => {
      chunks.push(chunk);
      arrivals.push(Date.now() - startedAt);
    });
    response.on("error", reject);
    response.on("end", () =>
      resolve({
        status: response.statusCode ?? 0,
        headers: response.headers,
        body: chunks.join(""),
        arrivals,
      }),
    );
  });

const gatewayRequest = ({ path, headers, method = "GET", body = [] }: GatewayRequestOptions) =>
  new Promise<GatewayResponse>((resolve, reject) => {
    const startedAt = Date.now();
    const request = httpRequest(
      {
        host: "127.0.0.1",
        port: state.gateway?.port,
        path,
        method,
        headers: definedHeaders(headers),
        agent: false,
      },
      (response) => collect(response, startedAt).then(resolve, reject),
    );

    request.on("error", reject);
    for (const chunk of body) request.write(chunk);
    request.end();
  });

const echoed = (response: GatewayResponse): EchoedRequest => JSON.parse(response.body);

const zeroMaskedTextFrame = (text: string) => {
  const payload = Buffer.from(text);

  return Buffer.concat([
    Buffer.from([TEXT_FRAME, MASK_BIT + payload.length]),
    Buffer.alloc(4),
    payload,
  ]);
};

const websocketUpgrade = (headers: PreviewHeaders) =>
  new Promise<GatewayResponse>((resolve, reject) => {
    const request = httpRequest({
      host: "127.0.0.1",
      port: state.gateway?.port,
      path: "/ws",
      headers: definedHeaders({
        ...headers,
        connection: "Upgrade",
        upgrade: "websocket",
        "sec-websocket-version": "13",
        "sec-websocket-key": Buffer.from("reintersect-key!").toString("base64"),
      }),
    });

    request.on("upgrade", (response: IncomingMessage, socket: Socket) => {
      socket.once("data", (frame: Buffer) => {
        resolve({
          status: response.statusCode ?? 0,
          headers: response.headers,
          body: frame.subarray(2, 2 + frame[1]).toString(),
          arrivals: [],
        });
        socket.destroy();
      });
      socket.write(zeroMaskedTextFrame("ping"));
    });
    request.on("response", (response) => collect(response, Date.now()).then(resolve, reject));
    request.on("error", reject);
    request.end();
  });

const viewerRequest = ({ path, viewer, destination, mode, headers = {} }: ViewerRequestOptions) =>
  gatewayRequest({
    path,
    headers: previewHeaders(ports.preload, {
      [VIEWER_HEADER]: viewer,
      "sec-fetch-dest": destination,
      "sec-fetch-mode": mode,
      ...headers,
    }),
  });

const learnPage = async (path: string, viewer: string) => {
  await viewerRequest({ path, viewer, ...NAVIGATION });
  await viewerRequest({ path: "/src/main.ts", viewer, ...MODULE_FETCH });
};

const preloadLinks = (urls: ReadonlyArray<string>) =>
  urls.map((url) => `<link rel="modulepreload" href="${url}">`).join("");

const controlSocketPath = () => join(state.dir ?? "", "run", "gateway.sock");

const controlRequest = ({
  path,
  method = "GET",
  body,
  socketPath = controlSocketPath(),
}: ControlRequestOptions) =>
  new Promise<GatewayResponse>((resolve, reject) => {
    const request = httpRequest({ socketPath, path, method }, (response) =>
      collect(response, Date.now()).then(resolve, reject),
    );

    request.on("error", reject);
    request.end(body);
  });

const postWarm = (target: object) =>
  controlRequest({ path: "/warm", method: "POST", body: JSON.stringify(target) });

const warmStatus = async (port: number) => {
  const response = await controlRequest({ path: "/status" });
  const status: GatewayStatus = JSON.parse(response.body);

  return status.warms[String(port)];
};

const settledWarm = async (port: number, expected: WarmStatus["state"]) => {
  await vi.waitFor(async () => expect((await warmStatus(port))?.state).toBe(expected), {
    timeout: 5000,
    interval: 20,
  });

  return warmStatus(port);
};

beforeAll(async () => {
  const gatewayModule: PreviewGatewayModule = await import(runtimeUrl("preview-gateway.mjs"));
  const proxyModule: BrowserProxyModule = await import(runtimeUrl("browser-proxy.mjs"));
  const dir = await mkdtemp(join(tmpdir(), "rpg-"));
  const certificate = await proxyModule.generateProxyCertificate({
    dir: join(dir, "cert"),
    root: "previews.test",
  });
  const httpsUpstream = createHttpsServer(certificate, upstreamApp);
  const closedServer = createServer();

  Object.assign(ports, {
    http: await listen(httpUpstream),
    https: await listen(httpsUpstream),
    reuse: await listen(reuseUpstream),
    closed: await listen(closedServer),
    preload: await listen(preloadUpstream),
    vite: await listen(viteUpstream),
    slowVite: await listen(slowViteUpstream),
    autoVite: await listen(autoViteUpstream),
    oneShot: await listen(oneShotUpstream),
  });
  await closeServer(closedServer);
  Object.assign(state, {
    module: gatewayModule,
    httpsUpstream,
    dir,
    gateway: await gatewayModule.createPreviewGateway({
      secret: SECRET,
      socketPath: join(dir, "run", "gateway.sock"),
      port: 0,
      host: "127.0.0.1",
    }),
  });
});

afterAll(async () => {
  await state.gateway?.close();
  for (const socket of upgradedSockets) socket.destroy();
  await Promise.all(
    [
      httpUpstream,
      reuseUpstream,
      preloadUpstream,
      viteUpstream,
      slowViteUpstream,
      autoViteUpstream,
      oneShotUpstream,
      state.httpsUpstream,
    ]
      .filter((server): server is Server => server !== undefined)
      .map(closeServer),
  );
  if (state.dir !== undefined) await rm(state.dir, { recursive: true, force: true });
});

describe("preview gateway runtime", () => {
  it("answers the readiness probe with an empty 403", async () => {
    const response = await gatewayRequest({ path: "/", headers: {} });

    expect(response.status).toBe(403);
    expect(response.body).toBe("");
  });

  it.each<[string, PreviewHeaders]>([
    ["a missing secret", { "x-reintersect-preview-secret": undefined }],
    ["a wrong secret", { "x-reintersect-preview-secret": `${SECRET.slice(0, -1)}x` }],
    ["a wrong-length secret", { "x-reintersect-preview-secret": `${SECRET}x` }],
    ["the reserved gateway port", { "x-reintersect-preview-port": "3199" }],
    ["a privileged port", { "x-reintersect-preview-port": "80" }],
    ["a malformed preview host", { "x-reintersect-preview-host": "App.example/path" }],
    ["a non-http forwarded proto", { "x-forwarded-proto": "ftp" }],
    ["an unknown upstream protocol", { "x-reintersect-preview-protocol": "ws" }],
  ])("refuses %s with an empty 403", async (_label, overrides: PreviewHeaders) => {
    const before = received.length;
    const response = await gatewayRequest({
      path: "/echo",
      headers: previewHeaders(ports.http, overrides),
    });

    expect(response.status).toBe(403);
    expect(response.body).toBe("");
    expect(received.length).toBe(before);
  });

  it("routes to the loopback port with rewritten forwarding headers", async () => {
    const response = await gatewayRequest({
      path: "/echo?query=1",
      headers: previewHeaders(ports.http, {
        connection: "close, x-hop",
        "x-hop": "dropped",
        "x-forwarded-for": "203.0.113.7",
        "x-forwarded-host": "spoofed.example",
        "x-app": "kept",
        "proxy-authorization": "Basic cHJldmlldzpzZWNyZXQ=",
        [VIEWER_HEADER]: "viewer-0123456789abcdef",
        "sec-fetch-dest": "document",
      }),
    });
    const request = echoed(response);

    expect(response.status).toBe(200);
    expect(request.method).toBe("GET");
    expect(request.headers.host).toBe(HOST);
    expect(request.headers["x-forwarded-host"]).toBe(HOST);
    expect(request.headers["x-forwarded-proto"]).toBe("https");
    expect(request.headers["x-forwarded-for"]).toBe("203.0.113.7, 127.0.0.1");
    expect(request.headers["x-app"]).toBe("kept");
    expect(request.headers["x-hop"]).toBeUndefined();
    expect(request.headers[VIEWER_HEADER]).toBeUndefined();
    expect(request.headers["proxy-authorization"]).toBeUndefined();
    expect(
      Object.keys(request.headers).filter((name) => name.startsWith("x-reintersect-preview-")),
    ).toEqual([]);
  });

  it("streams a request body through to the app", async () => {
    const response = await gatewayRequest({
      path: "/echo",
      method: "POST",
      headers: previewHeaders(ports.http, { "content-type": "text/plain" }),
      body: ["first ", "second"],
    });

    expect(response.status).toBe(200);
    expect(echoed(response)).toMatchObject({ method: "POST", body: "first second" });
  });

  it("streams server-sent events as the app writes them", async () => {
    const response = await gatewayRequest({
      path: "/events",
      headers: previewHeaders(ports.http),
    });

    expect(response.body).toBe("data: tick 1\n\ndata: tick 2\n\ndata: tick 3\n\n");
    expect(response.arrivals.length).toBeGreaterThanOrEqual(3);
    expect(response.arrivals[0]).toBeLessThan(400);
    expect((response.arrivals.at(-1) ?? 0) - response.arrivals[0]).toBeGreaterThanOrEqual(200);
  });

  it("adds rei-app server timing after the app's own entry", async () => {
    const plain = await gatewayRequest({ path: "/echo", headers: previewHeaders(ports.http) });
    const timed = await gatewayRequest({ path: "/timed", headers: previewHeaders(ports.http) });

    expect(plain.headers["server-timing"]).toMatch(/^rei-app;dur=\d+\.\d$/u);
    expect(timed.headers["server-timing"]).toMatch(/^app;dur=12, rei-app;dur=\d+\.\d$/u);
    expect(timed.body).toBe("timed");
    expect(timed.headers["proxy-authenticate"]).toBeUndefined();
  });

  it("keeps more than 64 upstream requests open at once", async () => {
    const requests = Array.from({ length: 65 }, () =>
      gatewayRequest({ path: "/hold", headers: previewHeaders(ports.http) }),
    );

    await vi.waitFor(() => expect(held).toHaveLength(65), { timeout: 5000, interval: 20 });
    for (const response of held.splice(0)) response.end("released");

    const responses = await Promise.all(requests);

    expect(responses.map((response) => response.body)).toEqual(
      Array.from({ length: 65 }, () => "released"),
    );
  });

  it("reuses one upstream connection for sequential requests", async () => {
    const first = await gatewayRequest({ path: "/echo", headers: previewHeaders(ports.reuse) });
    const second = await gatewayRequest({ path: "/echo", headers: previewHeaders(ports.reuse) });

    expect([first.status, second.status]).toEqual([200, 200]);
    expect(reusedConnections).toHaveLength(1);
  });

  it("forwards to an https app with the bare preview host as SNI", async () => {
    const response = await gatewayRequest({
      path: "/echo",
      headers: previewHeaders(ports.https, {
        "x-reintersect-preview-protocol": "https",
        "x-reintersect-preview-host": `${HOST}:8443`,
      }),
    });
    const request = echoed(response);

    expect(response.status).toBe(200);
    expect(request.servername).toBe(HOST);
    expect(request.headers.host).toBe(`${HOST}:8443`);
  });

  it("answers waiting_for_server when nothing listens on the port", async () => {
    const response = await gatewayRequest({ path: "/", headers: previewHeaders(ports.closed) });

    expect(response.status).toBe(503);
    expect(response.body).toBe(WAITING_BODY);
    expect(response.headers).toMatchObject({
      "content-type": "application/json",
      "cache-control": "private, no-store",
      "retry-after": "2",
    });
  });

  it("replays a GET once when its reused upstream socket was already closed", async () => {
    const before = oneShotRequests.length;
    const connectionsBefore = oneShotConnections.length;
    const first = await gatewayRequest({ path: "/first", headers: previewHeaders(ports.oneShot) });
    const second = await gatewayRequest({
      path: "/second",
      headers: previewHeaders(ports.oneShot),
    });

    expect([first.status, second.status]).toEqual([200, 200]);
    expect(second.body).toBe("served GET /second");
    expect(second.headers["server-timing"]).toMatch(/^rei-app;dur=\d+\.\d$/u);
    expect(oneShotRequests.slice(before)).toEqual(["GET /first", "GET /second", "GET /second"]);
    expect(oneShotConnections.length - connectionsBefore).toBe(2);
  });

  it("answers waiting_for_server without replaying a POST on a closed reused socket", async () => {
    await gatewayRequest({ path: "/prime", headers: previewHeaders(ports.oneShot) });

    const before = oneShotRequests.length;
    const connectionsBefore = oneShotConnections.length;
    const response = await gatewayRequest({
      path: "/post",
      method: "POST",
      headers: previewHeaders(ports.oneShot),
    });

    expect(response.status).toBe(503);
    expect(response.body).toBe(WAITING_BODY);
    expect(oneShotRequests.slice(before)).toEqual(["POST /post"]);
    expect(oneShotConnections.length).toBe(connectionsBefore);
  });

  it("pipes authorized WebSocket upgrades to the app", async () => {
    await expect(websocketUpgrade(previewHeaders(ports.http))).resolves.toMatchObject({
      status: 101,
      body: "echo:ping",
    });
  });

  it("refuses an unauthorized WebSocket upgrade with a raw 403", async () => {
    const response = await websocketUpgrade(
      previewHeaders(ports.http, { "x-reintersect-preview-secret": undefined }),
    );

    expect(response.status).toBe(403);
    expect(response.body).toBe("");
  });

  it("answers waiting_for_server for a WebSocket upgrade when nothing listens", async () => {
    const response = await websocketUpgrade(previewHeaders(ports.closed));

    expect(response.status).toBe(503);
    expect(response.body).toBe(WAITING_BODY);
    expect(response.headers["retry-after"]).toBe("2");
  });

  it.each<[string, string]>([
    ["GET", "/warm"],
    ["POST", "/status"],
    ["GET", "/unknown"],
  ])("answers %s %s on the owner-only control socket with a 404", async (method, path) => {
    const socketPath = controlSocketPath();
    const response = await controlRequest({ path, method });

    expect(response.status).toBe(404);
    expect(response.headers["content-type"]).toBe("application/json");
    expect(response.body).toBe('{"error":"not_found"}');
    expect((await stat(socketPath)).mode % 0o1000).toBe(0o600);
    expect((await stat(dirname(socketPath))).mode % 0o1000).toBe(0o700);
  });

  it("replaces a stale control socket file", async () => {
    const socketPath = join(state.dir ?? "", "stale.sock");

    await writeFile(socketPath, "stale");

    const gateway = await state.module?.createPreviewGateway({
      secret: SECRET,
      socketPath,
      port: 0,
      host: "127.0.0.1",
    });
    const response = await controlRequest({ path: "/status", socketPath });

    await gateway?.close();
    expect(response.status).toBe(200);
    expect(response.body).toBe('{"warms":{}}');
  });
});

describe("preview gateway learned modulepreload", () => {
  it("preloads the module scripts a viewer's previous load fetched", async () => {
    const viewer = "viewer-learns";
    const revalidate = { "if-none-match": PAGE_ETAG };
    const first = await viewerRequest({ path: "/", viewer, ...NAVIGATION, headers: revalidate });

    await viewerRequest({ path: "/src/main.ts", viewer, ...MODULE_FETCH });
    await viewerRequest({ path: "/src/dep.js?v=1", viewer, ...MODULE_FETCH });
    await viewerRequest({ path: "/src/classic.js", viewer, ...CLASSIC_FETCH });
    await viewerRequest({ path: "/src/data.json", viewer, ...MODULE_FETCH });
    await viewerRequest({ path: "/src/missing.ts", viewer, ...MODULE_FETCH });
    await viewerRequest({ path: "/src/fetched.ts", viewer, destination: "empty", mode: "cors" });

    const second = await viewerRequest({ path: "/", viewer, ...NAVIGATION, headers: revalidate });
    const documents = preloadReceived.filter((headers) => headers["sec-fetch-dest"] === "document");

    expect(first.status).toBe(304);
    expect(first.headers["x-reintersect-preload"]).toBeUndefined();
    expect(second.status).toBe(200);
    expect(second.headers["x-reintersect-preload"]).toBe("2");
    expect(second.body).toBe(
      PAGE.replace("</head>", `${preloadLinks(["/src/main.ts", "/src/dep.js?v=1"])}</head>`),
    );
    expect(second.headers["content-length"]).toBeUndefined();
    expect(second.headers["transfer-encoding"]).toBe("chunked");
    expect(second.headers["server-timing"]).toMatch(/^rei-app;dur=\d+\.\d$/u);
    expect(documents.at(-1)?.["if-none-match"]).toBeUndefined();
    expect(preloadReceived.some((headers) => VIEWER_HEADER in headers)).toBe(false);
  });

  it("injects nothing into a document requested without a viewer key", async () => {
    await learnPage("/anonymous", "viewer-anonymous");

    const learned = await viewerRequest({
      path: "/anonymous",
      viewer: "viewer-anonymous",
      ...NAVIGATION,
    });
    const anonymous = await viewerRequest({ path: "/anonymous", ...NAVIGATION });

    expect(learned.headers["x-reintersect-preload"]).toBe("1");
    expect(anonymous.status).toBe(200);
    expect(anonymous.headers["x-reintersect-preload"]).toBeUndefined();
    expect(anonymous.body).toBe(PAGE);
  });

  it("sends the injected head while a streaming page is still rendering its body", async () => {
    await learnPage("/ssr", "viewer-ssr");

    const response = await viewerRequest({ path: "/ssr", viewer: "viewer-ssr", ...NAVIGATION });
    const head = SSR_HEAD.replace("</head>", `${preloadLinks(["/src/main.ts"])}</head>`);

    expect(response.headers["x-reintersect-preload"]).toBe("1");
    expect(response.body).toBe(`${head}${SSR_BODY}`);
    expect(response.arrivals[0]).toBeLessThan(300);
    expect((response.arrivals.at(-1) ?? 0) - response.arrivals[0]).toBeGreaterThanOrEqual(250);
  });

  it("injects into a page far larger than its head without buffering the body", async () => {
    await learnPage("/large", "viewer-large");

    const response = await viewerRequest({ path: "/large", viewer: "viewer-large", ...NAVIGATION });

    expect(response.headers["x-reintersect-preload"]).toBe("1");
    expect(response.body.length).toBe(LARGE_BODY.length + preloadLinks(["/src/main.ts"]).length);
    expect(response.body).toBe(
      LARGE_BODY.replace("</head>", `${preloadLinks(["/src/main.ts"])}</head>`),
    );
  });

  it.each<[string, string, string]>([
    ["a gzip-encoded page", "/gzip", PAGE],
    ["a page whose CSP uses a nonce", "/nonce", PAGE],
    ["a page whose head closes after 256 KiB", "/late-head", `${LATE_HEAD.join("")}${LATE_TAIL}`],
  ])("streams %s through untouched", async (_label, path, body) => {
    const viewer = `viewer${path}`;

    await learnPage(path, viewer);

    const response = await viewerRequest({ path, viewer, ...NAVIGATION });

    expect(response.status).toBe(200);
    expect(response.headers["x-reintersect-preload"]).toBeUndefined();
    expect(response.body.length).toBe(body.length);
    expect(response.body).toBe(body);
  });
});

describe("preview gateway warm control", () => {
  it("warms a port once on its first proxied document request", async () => {
    const navigate = () =>
      gatewayRequest({
        path: "/",
        headers: previewHeaders(ports.autoVite, { "sec-fetch-dest": "document" }),
      });
    const first = await navigate();
    const warmed = await settledWarm(ports.autoVite, "done");
    const second = navigate();

    await delay(50);

    const during = await warmStatus(ports.autoVite);

    await second;
    expect(first.status).toBe(200);
    expect(warmed).toMatchObject({ state: "done", modules: 2 });
    expect(during).toEqual(warmed);
    expect(autoViteReceived.filter((path) => path === "/src/dep.ts")).toHaveLength(1);
  });

  it("crawls the app and reports the warmed module count", async () => {
    const response = await postWarm({ port: ports.vite, protocol: "http", host: HOST });
    const status = await settledWarm(ports.vite, "done");

    expect(response.status).toBe(202);
    expect(JSON.parse(response.body)).toEqual({ status: "started" });
    expect(status).toMatchObject({ state: "done", modules: 2 });
    expect(status?.ms).toBeGreaterThanOrEqual(0);
    expect(new Set(viteReceived)).toEqual(new Set(["/", ...Object.keys(VITE_MODULES)]));
  });

  it("answers running while a warm for the same port is in flight", async () => {
    const target = { port: ports.slowVite, protocol: "http", host: HOST };
    const first = await postWarm(target);
    const second = await postWarm(target);
    const running = await warmStatus(ports.slowVite);

    expect([first.status, second.status]).toEqual([202, 202]);
    expect([JSON.parse(first.body), JSON.parse(second.body)]).toEqual([
      { status: "started" },
      { status: "running" },
    ]);
    expect(running?.state).toBe("running");
    await expect(settledWarm(ports.slowVite, "done")).resolves.toMatchObject({ modules: 2 });
  });

  it("reports a failed warm with one stderr line when nothing listens", async () => {
    const stderr = vi.spyOn(process.stderr, "write").mockImplementation(() => true);

    try {
      const response = await postWarm({ port: ports.closed, protocol: "http", host: HOST });
      const status = await settledWarm(ports.closed, "failed");
      const lines = stderr.mock.calls.map(([line]) => String(line));

      expect(response.status).toBe(202);
      expect(status).toMatchObject({ state: "failed", modules: 0 });
      expect(lines).toEqual([
        expect.stringMatching(
          new RegExp(`^preview-gateway: warm for port ${ports.closed} failed: [^\\n]+\\n$`, "u"),
        ),
      ]);
    } finally {
      stderr.mockRestore();
    }
  });

  it.each<[string, string]>([
    ["an empty body", ""],
    ["malformed JSON", "{"],
    ["a JSON array", "[]"],
    ["a string port", JSON.stringify({ port: "4173", protocol: "http", host: HOST })],
    ["a privileged port", JSON.stringify({ port: 80, protocol: "http", host: HOST })],
    ["the reserved gateway port", JSON.stringify({ port: 3199, protocol: "http", host: HOST })],
    ["an unknown protocol", JSON.stringify({ port: 4173, protocol: "ws", host: HOST })],
    ["a malformed host", JSON.stringify({ port: 4173, protocol: "http", host: "App.example/x" })],
    ["a missing host", JSON.stringify({ port: 4173, protocol: "http" })],
  ])("rejects a warm request with %s", async (_label, body) => {
    const response = await controlRequest({ path: "/warm", method: "POST", body });

    expect(response.status).toBe(400);
    expect(response.body).toBe('{"error":"invalid_request"}');
  });
});
