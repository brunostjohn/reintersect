import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { PinnedFetch } from "#services/linkFetch/pinnedFetch";
import { LinkDnsResolver } from "#services/linkFetch/ssrfGuard";
import { MCP_OAUTH_RESPONSE_MAX_BYTES } from "./constants";
import { McpOAuthEgress } from "./egress";

interface Connection {
  readonly url: string;
  readonly addresses: ReadonlyArray<string>;
  readonly init: RequestInit | undefined;
}

const egressWith = (
  answers: ReadonlyArray<ReadonlyArray<string>>,
  reply: () => Response = () => Response.json({ ok: true }),
) => {
  const lookups: Array<string> = [];
  const connections: Array<Connection> = [];
  const resolver = Layer.succeed(
    LinkDnsResolver,
    LinkDnsResolver.make({
      lookup: (hostname) => {
        const answer = answers[Math.min(lookups.length, answers.length - 1)] ?? [];

        lookups.push(hostname);

        return Effect.succeed([...answer]);
      },
    }),
  );
  const pins = Layer.succeed(
    PinnedFetch,
    PinnedFetch.make({
      to: (addresses) =>
        Object.assign(
          (input: string | URL | Request, init?: RequestInit) => {
            connections.push({ url: String(input), addresses, init });

            return Promise.resolve(reply());
          },
          { preconnect: () => undefined },
        ),
    }),
  );

  return {
    lookups,
    connections,
    layer: McpOAuthEgress.DefaultWithoutDependencies.pipe(
      Layer.provide(Layer.merge(resolver, pins)),
    ),
  };
};

describe("McpOAuthEgress", () => {
  it.effect("refuses plain http before any request leaves", () => {
    const { connections, layer } = egressWith([["93.184.216.34"]]);

    return Effect.gen(function* () {
      const egress = yield* McpOAuthEgress;

      const error = yield* Effect.tryPromise(() =>
        egress.fetch("http://as.example.com/token"),
      ).pipe(Effect.flip);

      expect(error.cause).toMatchObject({ _tag: "LinkBlockedError" });
      expect(connections).toEqual([]);
    }).pipe(Effect.provide(layer));
  });

  it.effect("refuses hosts that resolve to private addresses", () => {
    const { connections, layer } = egressWith([["169.254.169.254"]]);

    return Effect.gen(function* () {
      const egress = yield* McpOAuthEgress;

      const error = yield* Effect.tryPromise(() =>
        egress.fetch("https://metadata.example.com/.well-known/oauth-authorization-server"),
      ).pipe(Effect.flip);

      expect(error.cause).toMatchObject({ _tag: "LinkBlockedError" });
      expect(connections).toEqual([]);
    }).pipe(Effect.provide(layer));
  });

  it.effect("pins public https hosts to the validated address without following redirects", () => {
    const { connections, lookups, layer } = egressWith([["93.184.216.34"], ["127.0.0.1"]]);

    return Effect.gen(function* () {
      const egress = yield* McpOAuthEgress;

      const response = yield* Effect.promise(() =>
        egress.fetch("https://as.example.com/token", { method: "POST" }),
      );
      const rebound = yield* Effect.tryPromise(() =>
        egress.fetch("https://as.example.com/token"),
      ).pipe(Effect.flip);

      expect(response.ok).toBe(true);
      expect(lookups).toEqual(["as.example.com", "as.example.com"]);
      expect(connections).toEqual([
        {
          url: "https://as.example.com/token",
          addresses: ["93.184.216.34"],
          init: expect.objectContaining({ redirect: "manual", signal: expect.any(AbortSignal) }),
        },
      ]);
      expect(rebound.cause).toMatchObject({ _tag: "LinkBlockedError" });
    }).pipe(Effect.provide(layer));
  });

  it.effect("stops reading an authorization server answer past the size cap", () => {
    const { layer } = egressWith(
      [["93.184.216.34"]],
      () => new Response("x".repeat(MCP_OAUTH_RESPONSE_MAX_BYTES + 1)),
    );

    return Effect.gen(function* () {
      const egress = yield* McpOAuthEgress;

      const response = yield* Effect.promise(() =>
        egress.fetch("https://as.example.com/.well-known/oauth-authorization-server"),
      );
      const failure = yield* Effect.tryPromise(() => response.text()).pipe(Effect.flip);

      expect(failure.cause).toMatchObject({ _tag: "McpResponseTooLargeError" });
    }).pipe(Effect.provide(layer));
  });

  it.effect("treats only https endpoints as secure", () => {
    const { layer } = egressWith([[]]);

    return Effect.gen(function* () {
      const egress = yield* McpOAuthEgress;

      expect(egress.isSecureEndpoint("https://as.example.com/authorize")).toBe(true);
      expect(egress.isSecureEndpoint("http://as.example.com/authorize")).toBe(false);
      expect(egress.isSecureEndpoint("javascript:alert(1)")).toBe(false);
    }).pipe(Effect.provide(layer));
  });
});
