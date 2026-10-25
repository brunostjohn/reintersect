import { describe, expect, it } from "@effect/vitest";
import { ConfigProvider, Effect } from "effect";
import { evalCaptureEnabledFor } from "#calls/live/evalCapture";

const ORG_IDS = "VOICE_EVAL_CAPTURE_ORG_IDS";

const withConfig = (entries: ReadonlyArray<readonly [string, string]>) =>
  Effect.withConfigProvider(ConfigProvider.fromMap(new Map(entries)));

describe("voice eval capture config", () => {
  it.effect("stays off for every workspace when nothing is listed", () =>
    Effect.gen(function* () {
      expect(yield* evalCaptureEnabledFor("org-a").pipe(withConfig([]))).toBe(false);
      expect(yield* evalCaptureEnabledFor("org-a").pipe(withConfig([[ORG_IDS, ""]]))).toBe(false);
    }),
  );

  it.effect("turns on only for listed workspaces, ignoring spaces and blanks", () =>
    Effect.gen(function* () {
      const listed = withConfig([[ORG_IDS, " org-a, ,org-b "]]);

      expect(yield* evalCaptureEnabledFor("org-a").pipe(listed)).toBe(true);
      expect(yield* evalCaptureEnabledFor("org-b").pipe(listed)).toBe(true);
      expect(yield* evalCaptureEnabledFor("org-c").pipe(listed)).toBe(false);
      expect(yield* evalCaptureEnabledFor("").pipe(listed)).toBe(false);
    }),
  );
});
