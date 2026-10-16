import type { AddressInfo } from "node:net";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { gzipSync } from "node:zlib";
import { describe, expect, it } from "@effect/vitest";
import { Deferred, Effect, Exit, Fiber } from "effect";
import { fetchPinnedTo } from "#services/linkFetch/pinnedFetch";

interface Received {
  readonly method: string;
  readonly url: string;
  readonly host: string;
  readonly length: string | null;
  readonly body: string;
}

const readBody = (request: IncomingMessage) =>
  new Promise<string>((resolve) => {
    const chunks: Array<Buffer> = [];

    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
  });

const respond = (request: IncomingMessage, response: ServerResponse) => {
  if (request.url === "/redirect") {
    response.writeHead(302, { location: "http://127.0.0.1/internal" });
    response.end();
    return;
  }
  if (request.url === "/trickle") {
    response.writeHead(200, { "content-type": "text/plain" });
    response.write("first");
    return;
  }
  if (request.url === "/empty") {
    response.writeHead(204);
    response.end();
    return;
  }
  if (request.url === "/gzip") {
    response.writeHead(200, { "content-encoding": "gzip", "content-type": "text/plain" });
    response.end(gzipSync("compressed hello"));
    return;
  }

  response.writeHead(200, { "content-type": "text/plain", "set-cookie": ["a=1", "b=2"] });
  response.end("hello");
};

const localServer = Effect.acquireRelease(
  Effect.async<{ readonly server: Server; readonly received: Array<Received> }>((resume) => {
    const received: Array<Received> = [];
    const server = createServer((request, response) => {
      void readBody(request).then((body) => {
        received.push({
          method: request.method ?? "",
          url: request.url ?? "",
          host: request.headers.host ?? "",
          length: request.headers["content-length"] ?? null,
          body,
        });
        respond(request, response);
      });
    });

    server.listen(0, "127.0.0.1", () => resume(Effect.succeed({ server, received })));
  }),
  ({ server }) => Effect.async<void>((resume) => void server.close(() => resume(Effect.void))),
).pipe(
  Effect.map(({ server, received }) => ({
    port: (server.address() as AddressInfo).port,
    received,
  })),
);

describe("fetchPinnedTo", () => {
  it.scopedLive("connects to the pinned address while keeping the requested host", () =>
    Effect.gen(function* () {
      const { port, received } = yield* localServer;

      const pinned = fetchPinnedTo(["127.0.0.1"]);
      const response = yield* Effect.promise(() =>
        pinned(`http://rebind.test:${port}/hook?x=1`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ hello: "world" }),
        }),
      );

      expect(response.status).toBe(200);
      expect(response.headers.get("set-cookie")).toBe("a=1, b=2");
      expect(yield* Effect.promise(() => response.text())).toBe("hello");
      expect(received).toEqual([
        {
          method: "POST",
          url: "/hook?x=1",
          host: `rebind.test:${port}`,
          length: "17",
          body: '{"hello":"world"}',
        },
      ]);
    }),
  );

  it.scopedLive("returns redirects and empty responses without following or failing", () =>
    Effect.gen(function* () {
      const { port, received } = yield* localServer;

      const pinned = fetchPinnedTo(["127.0.0.1"]);
      const redirect = yield* Effect.promise(() => pinned(`http://rebind.test:${port}/redirect`));
      const empty = yield* Effect.promise(() => pinned(`http://rebind.test:${port}/empty`));
      const gzip = yield* Effect.promise(() => pinned(`http://rebind.test:${port}/gzip`));

      expect(redirect.status).toBe(302);
      expect(redirect.headers.get("location")).toBe("http://127.0.0.1/internal");
      expect(empty.status).toBe(204);
      expect(empty.body).toBeNull();
      expect(yield* Effect.promise(() => gzip.text())).toBe("compressed hello");
      expect(received.map(({ url }) => url)).toEqual(["/redirect", "/empty", "/gzip"]);
    }),
  );

  it.scopedLive("fails when the request or its body is aborted", () =>
    Effect.gen(function* () {
      const { port, received } = yield* localServer;
      const lifetime = yield* Deferred.make<AbortSignal>();

      const owner = yield* Effect.fork(
        Effect.async<never>((_, owned) => Deferred.unsafeDone(lifetime, Exit.succeed(owned))),
      );
      const signal = yield* Deferred.await(lifetime);
      const pinned = fetchPinnedTo(["127.0.0.1"]);
      const before = yield* Effect.tryPromise(() =>
        pinned(`http://rebind.test:${port}/`, { signal: AbortSignal.abort() }),
      ).pipe(Effect.flip);
      const trickle = yield* Effect.promise(() =>
        pinned(`http://rebind.test:${port}/trickle`, { signal }),
      );
      const reading = Effect.tryPromise(() => trickle.text()).pipe(Effect.flip, Effect.fork);
      const fiber = yield* reading;

      yield* Fiber.interrupt(owner);

      const during = yield* fiber.await;

      expect(before.cause).toMatchObject({ name: "AbortError" });
      expect(during._tag).toBe("Success");
      expect(received.map(({ url }) => url)).toEqual(["/trickle"]);
    }),
  );
});
