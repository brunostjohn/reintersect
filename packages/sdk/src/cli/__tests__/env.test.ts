import type { NodePlatformShape } from "#cli/nodePlatform";
import type { FakeRoutes, RecordedRequest } from "./fixtures";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer, Option } from "effect";
import { envList, envRemove, envSet } from "#cli/env";
import { logs } from "#cli/logs";
import {
  CredentialsLive,
  captureConsole,
  fakeHttpClient,
  memoryFileSystem,
  PathLive,
  PlainOutputLive,
  signedInEnvironment,
  terminalStub,
  testPlatform,
} from "./fixtures";

const ENTRY = {
  deliveryId: "delivery_1",
  installId: "install_1",
  versionId: "version_1",
  outcome: "ok",
  receivedAt: "2026-10-05T10:00:00.000Z",
  cpuTimeMs: 3,
  wallTimeMs: 9,
  truncated: false,
  droppedLogs: 0,
  logs: [{ level: "log", message: "rendered", timestamp: "2026-10-05T10:00:00.000Z" }],
  exceptions: [{ name: "TypeError", message: "nope", timestamp: "2026-10-05T10:00:00.000Z" }],
};

const appLayer = (
  requests: Array<RecordedRequest>,
  routes: FakeRoutes,
  platform: Partial<NodePlatformShape> = {},
) =>
  Layer.mergeAll(
    fakeHttpClient(requests, routes),
    testPlatform(platform),
    terminalStub(),
    CredentialsLive,
    PlainOutputLive,
  ).pipe(
    Layer.provideMerge(
      Layer.mergeAll(signedInEnvironment(), memoryFileSystem(new Map()), PathLive),
    ),
  );

describe("reintersect env", () => {
  it.effect("sets a value read from stdin without echoing it", () => {
    const requests: Array<RecordedRequest> = [];
    const lines: Array<string> = [];

    return Effect.gen(function* () {
      yield* envSet({ app: Option.none(), key: "API_TOKEN", target: "preview", plain: false }).pipe(
        captureConsole(lines),
      );

      expect(requests[0]).toMatchObject({
        method: "PUT",
        path: "/v0/apps/app_1/env/preview/API_TOKEN",
        json: { value: "s3cret", secret: true },
      });
      expect(lines).toStrictEqual([
        "Saved API_TOKEN for preview.",
        "Reintersect couldn't restart your hosted app with this change yet. Your next deploy picks it up.",
      ]);
      expect(lines.join("\n")).not.toContain("s3cret");
    }).pipe(
      Effect.provide(
        appLayer(
          requests,
          () => ({
            status: 200,
            body: {
              key: "API_TOKEN",
              target: "preview",
              secret: true,
              updatedAt: "2026-10-05T10:00:00.000Z",
              runtimeWarning: "redeploy-failed",
            },
          }),
          { readStdin: Effect.succeed("s3cret\n") },
        ),
      ),
    );
  });

  it.effect("refuses invalid names and empty values before calling the API", () => {
    const requests: Array<RecordedRequest> = [];

    return Effect.gen(function* () {
      const badKey = yield* Effect.flip(
        envSet({ app: Option.none(), key: "1BAD", target: "production", plain: false }),
      );
      const empty = yield* Effect.flip(
        envSet({ app: Option.none(), key: "GOOD", target: "production", plain: true }),
      );

      expect(badKey._tag).toBe("CliInputError");
      expect(empty._tag).toBe("CliInputError");
      expect(requests).toHaveLength(0);
    }).pipe(Effect.provide(appLayer(requests, () => ({ status: 500, body: {} }))));
  });

  it.effect("refuses a value over the 5 KB limit without sending or echoing it", () => {
    const requests: Array<RecordedRequest> = [];
    const value = "x".repeat(5 * 1024 + 1);

    return Effect.gen(function* () {
      const tooLarge = yield* Effect.flip(
        envSet({ app: Option.none(), key: "BIG", target: "preview", plain: false }),
      );

      expect(tooLarge).toMatchObject({
        _tag: "CliInputError",
        detail: "The value for BIG can be at most 5120 bytes and can't contain NUL characters.",
      });
      expect(requests).toHaveLength(0);
    }).pipe(
      Effect.provide(
        appLayer(requests, () => ({ status: 500, body: {} }), {
          readStdin: Effect.succeed(value),
        }),
      ),
    );
  });

  it.effect("lists names as a table and removes a variable", () => {
    const requests: Array<RecordedRequest> = [];
    const lines: Array<string> = [];

    return Effect.gen(function* () {
      yield* envList({ app: Option.none(), target: Option.some("production") }).pipe(
        captureConsole(lines),
      );
      yield* envRemove({ app: Option.none(), key: "API_TOKEN", target: "production" }).pipe(
        captureConsole(lines),
      );

      expect(requests[0]).toMatchObject({
        path: "/v0/apps/app_1/env",
        search: "?target=production",
      });
      expect(lines[0]).toBe(
        [
          "KEY        TARGET      KIND    UPDATED",
          "API_TOKEN  production  secret  2026-10-05 10:00:00",
        ].join("\n"),
      );
      expect(lines.at(-1)).toBe("Removed API_TOKEN from production.");
    }).pipe(
      Effect.provide(
        appLayer(requests, ({ method }) =>
          method === "GET"
            ? {
                status: 200,
                body: {
                  items: [
                    {
                      key: "API_TOKEN",
                      target: "production",
                      secret: true,
                      updatedAt: "2026-10-05T10:00:00.000Z",
                    },
                  ],
                },
              }
            : {
                status: 200,
                body: { key: "API_TOKEN", target: "production", runtimeWarning: null },
              },
        ),
      ),
    );
  });
});

describe("reintersect logs", () => {
  it.effect("prints runtime log entries with their lines and exceptions", () => {
    const requests: Array<RecordedRequest> = [];
    const lines: Array<string> = [];

    return Effect.gen(function* () {
      yield* logs({ app: Option.none(), follow: false, limit: Option.some(10) }).pipe(
        captureConsole(lines),
      );

      expect(requests[0]).toMatchObject({ path: "/v0/apps/app_1/logs", search: "?limit=10" });
      expect(lines).toStrictEqual([
        [
          "2026-10-05 10:00:00  ok  delivery_1  3 ms CPU",
          "  log   rendered",
          "  ! TypeError: nope",
        ].join("\n"),
      ]);
    }).pipe(Effect.provide(appLayer(requests, () => ({ status: 200, body: { items: [ENTRY] } }))));
  });

  it.effect("refuses a --limit over 200 before calling the API", () => {
    const requests: Array<RecordedRequest> = [];

    return Effect.gen(function* () {
      const failure = yield* Effect.flip(
        logs({ app: Option.none(), follow: false, limit: Option.some(201) }),
      );

      expect(failure).toMatchObject({
        _tag: "CliInputError",
        detail: "--limit takes a whole number from 1 to 200.",
      });
      expect(requests).toHaveLength(0);
    }).pipe(Effect.provide(appLayer(requests, () => ({ status: 500, body: {} }))));
  });

  it.effect("explains when the app is not hosted by Reintersect", () =>
    Effect.gen(function* () {
      const failure = yield* Effect.flip(
        logs({ app: Option.none(), follow: false, limit: Option.none() }),
      );

      expect(failure).toMatchObject({
        _tag: "CliRequestFailedError",
        detail: "Only apps hosted by Reintersect keep runtime logs.",
      });
    }).pipe(
      Effect.provide(
        appLayer([], () => ({
          status: 422,
          body: {
            _tag: "ReintersectAppNotHostedError",
            message: "Only apps hosted by Reintersect keep runtime logs.",
            path: ["appId"],
            appId: "app_1",
          },
        })),
      ),
    ),
  );
});
