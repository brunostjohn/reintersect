import { describe, expect, it } from "@effect/vitest";
import { ConfigProvider, Duration, Effect, Fiber, TestClock } from "effect";
import { vi } from "vitest";
import { ReintersectClient } from "./client";
import { Reintersect } from "./service";
import { DEFAULT_REQUEST_TIMEOUT_MILLISECONDS } from "./transport";

const TEST_CONFIG_PROVIDER = ConfigProvider.fromMap(
  new Map([
    ["REINTERSECT_API_KEY", "rei_environment"],
    ["REINTERSECT_BASE_URL", "https://environment.example.com/"],
  ]),
);
const API_KEY_CONFIG_PROVIDER = ConfigProvider.fromMap(
  new Map([["REINTERSECT_API_KEY", "rei_environment"]]),
);

const acquireClient = Effect.gen(function* () {
  const reintersect = yield* Reintersect;

  expect(reintersect.identity).toBeDefined();
});

const identityResponse = () =>
  new Response(
    JSON.stringify({
      access: "readWrite",
      memberId: "member-id",
      userId: "user-id",
      workspaceId: "workspace-id",
    }),
    { headers: { "content-type": "application/json" } },
  );

const expectedFetch = (baseUrl: string, apiKey: string) =>
  vi.fn<typeof fetch>((input, init) => {
    const request = input instanceof Request ? input : new Request(input, init);
    expect(request.url).toBe(`${baseUrl}/v0/identity/whoami`);
    expect(request.headers.get("authorization")).toBe(`Bearer ${apiKey}`);

    return Promise.resolve(identityResponse());
  });

describe("ReintersectClient layers", () => {
  it.effect("accept layer construction without options", () =>
    Effect.all([
      acquireClient.pipe(Effect.provide(ReintersectClient.layer())),
      acquireClient.pipe(Effect.provide(ReintersectClient.layerConfig())),
    ]).pipe(Effect.withConfigProvider(TEST_CONFIG_PROVIDER)),
  );

  it.effect("fills missing layer options from Config", () => {
    const fetchImplementation = expectedFetch("https://environment.example.com", "rei_environment");

    return Effect.gen(function* () {
      const reintersect = yield* Reintersect;

      yield* reintersect.identity.whoami();
      expect(fetchImplementation).toHaveBeenCalledOnce();
    }).pipe(
      Effect.provide(ReintersectClient.layer({ fetch: fetchImplementation })),
      Effect.withConfigProvider(TEST_CONFIG_PROVIDER),
    );
  });

  it.effect("fills missing layerConfig options from Config", () => {
    const fetchImplementation = expectedFetch("https://environment.example.com", "rei_environment");

    return Effect.gen(function* () {
      const reintersect = yield* Reintersect;

      yield* reintersect.identity.whoami();
      expect(fetchImplementation).toHaveBeenCalledOnce();
    }).pipe(
      Effect.provide(ReintersectClient.layerConfig({ fetch: fetchImplementation })),
      Effect.withConfigProvider(TEST_CONFIG_PROVIDER),
    );
  });

  it.effect("uses the production base URL when Config does not provide one", () => {
    const fetchImplementation = expectedFetch("https://api.reintersect.com", "rei_environment");

    return Effect.gen(function* () {
      const reintersect = yield* Reintersect;

      yield* reintersect.identity.whoami();
      expect(fetchImplementation).toHaveBeenCalledOnce();
    }).pipe(
      Effect.provide(ReintersectClient.layerConfig({ fetch: fetchImplementation })),
      Effect.withConfigProvider(API_KEY_CONFIG_PROVIDER),
    );
  });

  it.effect("times out a hanging file metadata request before downloading bytes", () => {
    const fetchImplementation = vi.fn<typeof fetch>(() => new Promise<Response>(() => undefined));

    return Effect.gen(function* () {
      const reintersect = yield* Reintersect;

      const fiber = yield* reintersect.files.download({ fileId: "file-id" }).pipe(Effect.fork);
      yield* TestClock.adjust(Duration.millis(DEFAULT_REQUEST_TIMEOUT_MILLISECONDS));
      const error = yield* Fiber.join(fiber).pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "ReintersectSdkTimeoutError",
        operation: "files.download",
        timeoutMilliseconds: DEFAULT_REQUEST_TIMEOUT_MILLISECONDS,
      });
      expect(fetchImplementation).toHaveBeenCalledOnce();
    }).pipe(
      Effect.provide(
        ReintersectClient.layer({
          apiKey: "rei_test",
          baseUrl: "https://example.com",
          fetch: fetchImplementation,
        }),
      ),
    );
  });
});
