import type { RecordedRequest } from "./fixtures";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { CliCheckFailedError, CliSignedOutError } from "#cli/errors";
import { runCli } from "#cli/main";
import { RelaySockets } from "#cli/relaySocket";
import { describeCliFailure } from "#cli/report";
import { WorkerRuntime } from "#cli/workerRuntime";
import {
  CredentialsLive,
  captureConsole,
  fakeHttpClient,
  memoryFileSystem,
  PathLive,
  PlainOutputLive,
  signedInEnvironment,
  terminalStub,
  testBundler,
  testPlatform,
} from "./fixtures";

const cliLayer = (
  argv: ReadonlyArray<string>,
  requests: Array<RecordedRequest>,
  displayed: Array<string>,
) =>
  Layer.mergeAll(
    fakeHttpClient(requests, () => ({
      status: 200,
      body: {
        key: "TOKEN",
        target: "preview",
        secret: true,
        updatedAt: "2026-10-05T00:00:00.000Z",
        runtimeWarning: null,
      },
    })),
    testPlatform({ argv: ["node", "reintersect", ...argv], readStdin: Effect.succeed("value") }),
    testBundler([]),
    Layer.succeed(WorkerRuntime, { start: () => Effect.die("not used") }),
    Layer.succeed(RelaySockets, {
      ensureSupported: Effect.void,
      open: () => Effect.die("not used"),
    }),
    terminalStub(displayed),
    CredentialsLive,
    PlainOutputLive,
  ).pipe(
    Layer.provideMerge(
      Layer.mergeAll(
        signedInEnvironment(),
        memoryFileSystem(new Map([["/project/src/app.ts", "export const value = 1"]])),
        PathLive,
      ),
    ),
  );

describe("reintersect commands", () => {
  it.effect("exits 1 from check when the entry exports no app", () => {
    const lines: Array<string> = [];

    return Effect.gen(function* () {
      const code = yield* runCli.pipe(captureConsole(lines));

      expect(code).toBe(1);
      expect(lines.join("\n")).toContain("(app-export-missing)");
      expect(lines.join("\n")).toContain("reintersect check found 1 error");
    }).pipe(Effect.provide(cliLayer(["check"], [], [])));
  });

  it.effect("parses env set flags and arguments", () => {
    const requests: Array<RecordedRequest> = [];

    return Effect.gen(function* () {
      const code = yield* runCli.pipe(captureConsole([]));

      expect(code).toBe(0);
      expect(requests[0]).toMatchObject({
        method: "PUT",
        path: "/v0/apps/app_9/env/preview/TOKEN",
        json: { value: "value", secret: false },
      });
    }).pipe(
      Effect.provide(
        cliLayer(["env", "set", "--preview", "--plain", "--app", "app_9", "TOKEN"], requests, []),
      ),
    );
  });

  it.effect("rejects unknown commands without crashing", () =>
    Effect.gen(function* () {
      const code = yield* runCli.pipe(captureConsole([]));

      expect(code).toBe(1);
    }).pipe(Effect.provide(cliLayer(["launch"], [], []))),
  );

  it("describes failures without em dashes", () => {
    const messages = [
      describeCliFailure(new CliSignedOutError({ baseUrl: "https://api.reintersect.com" })),
      describeCliFailure(new CliCheckFailedError({ errors: 2 })),
      describeCliFailure(new Error("plain")),
    ];

    expect(messages[0]).toContain("reintersect login");
    expect(messages[2]).toBe("plain");
    expect(messages[1]).toContain("2 errors");
    expect(messages.join(" ")).not.toContain(String.fromCharCode(0x20_14));
  });
});
