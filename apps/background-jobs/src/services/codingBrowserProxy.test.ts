import type { IncomingHttpHeaders, Server } from "node:http";
import type { Socket } from "node:net";
import { createHash } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { request as httpsRequest } from "node:https";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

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

const ROOT = "previews.test";
const HOST = `3000-app.${ROOT}`;
const WEBSOCKET_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
const TEXT_FRAME = 0x81;
const MASK_BIT = 0x80;
const ZERO_MASKED_HEADER_BYTES = 6;
const packaged = createRequire(import.meta.url);
const proxyModuleUrl = pathToFileURL(
  packaged.resolve("@reintersect/sandbox-image/runtime/browser-proxy.mjs"),
).href;

const seenHeaders: Array<IncomingHttpHeaders> = [];
const upgradedSockets = new Set<Socket>();

const upstreamServer = createServer((request, response) => {
  seenHeaders.push(request.headers);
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

const state: { proxy?: PreviewProxy; dir?: string } = {};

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

const zeroMaskedTextFrame = (text: string) => {
  const payload = Buffer.from(text);

  return Buffer.concat([
    Buffer.from([TEXT_FRAME, MASK_BIT + payload.length]),
    Buffer.alloc(4),
    payload,
  ]);
};

const websocketEcho = (text: string) =>
  new Promise<string>((resolve, reject) => {
    const request = httpsRequest({
      host: "127.0.0.1",
      port: state.proxy?.port,
      path: "/ws",
      servername: HOST,
      rejectUnauthorized: false,
      headers: {
        host: HOST,
        connection: "Upgrade",
        upgrade: "websocket",
        "sec-websocket-version": "13",
        "sec-websocket-key": Buffer.from("reintersect-key!").toString("base64"),
      },
    });

    request.on("upgrade", (_response, socket: Socket) => {
      socket.once("data", (frame: Buffer) => {
        resolve(frame.subarray(2, 2 + frame[1]).toString());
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
  const proxy = await proxyModule.createPreviewProxy(certificate);
  const upstreamPort = await listen(upstreamServer);

  proxy.route(HOST, { port: upstreamPort, protocol: "http" });
  Object.assign(state, { proxy, dir });
});

afterAll(async () => {
  await state.proxy?.close();
  for (const socket of upgradedSockets) socket.destroy();
  upstreamServer.closeAllConnections();
  await new Promise((resolve) => upstreamServer.close(resolve));
  if (state.dir !== undefined) await rm(state.dir, { recursive: true, force: true });
});

describe("browser preview proxy", () => {
  it("forwards the public host and scheme to the upstream", async () => {
    const response = await proxyRequest(HOST, "/");
    const headers = seenHeaders.at(-1);

    expect(response).toEqual({ status: 200, body: "hello" });
    expect(headers?.host).toBe(HOST);
    expect(headers?.["x-forwarded-host"]).toBe(HOST);
    expect(headers?.["x-forwarded-proto"]).toBe("https");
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

  it("pipes WebSocket upgrades to the upstream", async () => {
    await expect(websocketEcho("ping")).resolves.toBe("echo:ping");
  });

  it("answers 502 for an unrouted host", async () => {
    await expect(proxyRequest(`4000-other.${ROOT}`, "/")).resolves.toEqual({
      status: 502,
      body: '{"error":"preview_not_routed"}',
    });
  });
});
