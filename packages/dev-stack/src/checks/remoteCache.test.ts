import { HttpClient, type HttpClientRequest, HttpClientResponse } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { hasRemoteArtifact, type RemoteCache } from "#checks/remoteCache";

const CACHE: RemoteCache = {
  apiUrl: "https://cache.example",
  teamId: "team_example",
  token: "secret-token",
};

interface FakeResponse {
  readonly status: number;
  readonly headers?: Record<string, string>;
}

const fakeClient = (respond: (request: HttpClientRequest.HttpClientRequest) => FakeResponse) => {
  const requests: Array<HttpClientRequest.HttpClientRequest> = [];
  const layer = Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make((request) => {
      requests.push(request);
      const { status, headers } = respond(request);
      return Effect.succeed(
        HttpClientResponse.fromWeb(request, new Response(null, { status, headers })),
      );
    }),
  );
  return { layer, requests };
};

describe("hasRemoteArtifact", () => {
  it.effect("follows the preflight location without sending the token there", () => {
    const { layer, requests } = fakeClient((request) =>
      request.method === "OPTIONS"
        ? { status: 200, headers: { location: "https://storage.example/signed" } }
        : { status: 206 },
    );

    return Effect.gen(function* () {
      expect(yield* hasRemoteArtifact({ cache: CACHE, hash: "0123456789abcdef" })).toBe(true);
      expect(requests.map(({ method, url }) => `${method} ${url}`)).toEqual([
        "OPTIONS https://cache.example/v8/artifacts/0123456789abcdef",
        "GET https://storage.example/signed",
      ]);
      expect(requests[0]?.headers.authorization).toBe("Bearer secret-token");
      expect(requests[1]?.headers.authorization).toBeUndefined();
      expect(requests[1]?.headers.range).toBe("bytes=0-0");
    }).pipe(Effect.provide(layer));
  });

  it.effect("asks the cache API directly when there is no preflight location", () => {
    const { layer, requests } = fakeClient((request) =>
      request.method === "OPTIONS" ? { status: 200 } : { status: 404 },
    );

    return Effect.gen(function* () {
      expect(yield* hasRemoteArtifact({ cache: CACHE, hash: "0123456789abcdef" })).toBe(false);
      expect(requests[1]?.url).toBe("https://cache.example/v8/artifacts/0123456789abcdef");
      expect(requests[1]?.headers.authorization).toBe("Bearer secret-token");
    }).pipe(Effect.provide(layer));
  });

  it.effect("treats a full 200 response as a stored artifact", () => {
    const { layer } = fakeClient((request) =>
      request.method === "OPTIONS"
        ? { status: 200, headers: { location: "https://storage.example/signed" } }
        : { status: 200 },
    );

    return hasRemoteArtifact({ cache: CACHE, hash: "0123456789abcdef" }).pipe(
      Effect.map((found) => expect(found).toBe(true)),
      Effect.provide(layer),
    );
  });
});
