import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { PinnedFetch } from "#services/linkFetch/pinnedFetch";
import { LinkDnsResolver } from "#services/linkFetch/ssrfGuard";
import { boundedFetch } from "./bounded";
import { McpClientEgress } from "./egress";

interface Connection {
  readonly url: string;
  readonly addresses: ReadonlyArray<string>;
  readonly init: RequestInit | undefined;
}

const resolverLayer = (answers: ReadonlyArray<ReadonlyArray<string>>, lookups: Array<string>) =>
  Layer.succeed(
    LinkDnsResolver,
    LinkDnsResolver.make({
      lookup: (hostname) => {
        const answer = answers[Math.min(lookups.length, answers.length - 1)] ?? [];

        lookups.push(hostname);

        return Effect.succeed([...answer]);
      },
    }),
  );

const recordingPins = (connections: Array<Connection>) =>
  Layer.succeed(
    PinnedFetch,
    PinnedFetch.make({
      to: (addresses) =>
        Object.assign(
          (input: string | URL | Request, init?: RequestInit) => {
            connections.push({ url: String(input), addresses, init });

            return Promise.resolve(Response.json({ ok: true }));
          },
          { preconnect: () => undefined },
        ),
    }),
  );

const egressWith = (answers: ReadonlyArray<ReadonlyArray<string>>) => {
  const lookups: Array<string> = [];
  const connections: Array<Connection> = [];

  return {
    lookups,
    connections,
    layer: McpClientEgress.DefaultWithoutDependencies.pipe(
      Layer.provide(Layer.merge(resolverLayer(answers, lookups), recordingPins(connections))),
    ),
  };
};

const sseStream = (chunks: ReadonlyArray<string>) =>
  new ReadableStream<Uint8Array>({
    start: (controller) => {
      for (const chunk of chunks) controller.enqueue(new TextEncoder().encode(chunk));
      controller.close();
    },
  });

describe("McpClientEgress", () => {
  it.effect("refuses plain http and private addresses before any request leaves", () => {
    const { connections, layer } = egressWith([["93.184.216.34"]]);

    return Effect.gen(function* () {
      const egress = yield* McpClientEgress;

      const insecure = yield* Effect.tryPromise(() =>
        egress.fetch("http://mcp.example.com/mcp"),
      ).pipe(Effect.flip);

      expect(insecure.cause).toMatchObject({ _tag: "LinkBlockedError" });
      expect(connections).toEqual([]);
    }).pipe(Effect.provide(layer));
  });

  it.effect("refuses hosts that resolve to private addresses", () => {
    const { connections, layer } = egressWith([["10.0.0.7"]]);

    return Effect.gen(function* () {
      const egress = yield* McpClientEgress;

      const error = yield* Effect.tryPromise(() =>
        egress.fetch("https://mcp.example.com/mcp"),
      ).pipe(Effect.flip);

      expect(error.cause).toMatchObject({ _tag: "LinkBlockedError" });
      expect(connections).toEqual([]);
    }).pipe(Effect.provide(layer));
  });

  it.effect("connects to the address it validated even when the name later rebinds", () => {
    const { connections, lookups, layer } = egressWith([["93.184.216.34"], ["10.0.0.7"]]);

    return Effect.gen(function* () {
      const egress = yield* McpClientEgress;

      const response = yield* Effect.promise(() =>
        egress.fetch("https://mcp.example.com/mcp", { method: "POST" }),
      );
      const rebound = yield* Effect.tryPromise(() =>
        egress.fetch("https://mcp.example.com/mcp", { method: "POST" }),
      ).pipe(Effect.flip);

      expect(response.ok).toBe(true);
      expect(lookups).toEqual(["mcp.example.com", "mcp.example.com"]);
      expect(connections).toEqual([
        {
          url: "https://mcp.example.com/mcp",
          addresses: ["93.184.216.34"],
          init: { method: "POST", redirect: "manual" },
        },
      ]);
      expect(rebound.cause).toMatchObject({ _tag: "LinkBlockedError" });
    }).pipe(Effect.provide(layer));
  });
});

describe("boundedFetch", () => {
  it.effect("errors POST bodies past the limit and lets GET streams carry many small events", () =>
    Effect.gen(function* () {
      const body = "x".repeat(64);
      const events = Array.from({ length: 8 }, (_, index) => `data: ${index}${"y".repeat(4)}\n\n`);
      const fetch = boundedFetch({
        fetch: async (_input, init) =>
          new Response(init?.method === "POST" ? body : sseStream(events)),
        limitBytes: 16,
      });

      const post = yield* Effect.promise(() =>
        fetch("https://mcp.example.com/mcp", { method: "POST" }),
      );
      const get = yield* Effect.promise(() =>
        fetch("https://mcp.example.com/mcp", { method: "GET" }),
      );
      const failure = yield* Effect.tryPromise(() => post.text()).pipe(Effect.flip);

      expect(failure.cause).toMatchObject({ _tag: "McpResponseTooLargeError", limitBytes: 16 });
      expect(yield* Effect.promise(() => get.text())).toBe(events.join(""));
    }),
  );

  it.effect("errors a GET stream once a single event passes the limit, across chunks", () =>
    Effect.gen(function* () {
      const fetch = boundedFetch({
        fetch: async () =>
          new Response(sseStream(["data: ok\r\n\r\n", "data: ", "z".repeat(10), "z".repeat(10)])),
        limitBytes: 16,
      });

      const get = yield* Effect.promise(() => fetch("https://mcp.example.com/mcp"));
      const failure = yield* Effect.tryPromise(() => get.text()).pipe(Effect.flip);

      expect(failure.cause).toMatchObject({ _tag: "McpResponseTooLargeError", limitBytes: 16 });
    }),
  );
});
