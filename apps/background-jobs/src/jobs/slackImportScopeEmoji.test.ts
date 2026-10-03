import { describe, expect, it } from "@effect/vitest";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Cause, Effect, Exit, Logger } from "effect";
import { SlackImportScopeEmoji } from "#jobs/slackImportScopeEmoji";

const IMPORT_ID = "slack-import-scope-emoji";

const testLayer = createAllDbsLayer({ seed: true });

interface CapturedLog {
  readonly level: string;
  readonly message: unknown;
}

const captureLogs = (logs: CapturedLog[]) =>
  Logger.replace(
    Logger.defaultLogger,
    Logger.make(({ logLevel, message }) => {
      logs.push({ level: logLevel.label, message });
    }),
  );

describe("SlackImportScopeEmoji", () => {
  it.effect("only logs the import after the final attempt fails", () =>
    Effect.gen(function* () {
      const logs: CapturedLog[] = [];

      const exit = yield* Effect.exit(
        (
          SlackImportScopeEmoji.onFinalFailure?.({ importId: IMPORT_ID }, Cause.die("boom")) ??
          Effect.void
        ).pipe(Effect.provide(captureLogs(logs))),
      );

      expect(exit).toStrictEqual(Exit.void);
      expect(logs).toEqual([
        { level: "WARN", message: [expect.any(String), { importId: IMPORT_ID }] },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );
});
