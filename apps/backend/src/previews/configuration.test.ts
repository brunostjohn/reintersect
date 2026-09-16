import { describe, expect, it } from "@effect/vitest";
import { ConfigProvider, Effect } from "effect";
import { previewServiceAuthorized } from "#previews/configuration";

const deployed = ConfigProvider.fromMap(
  new Map([
    ["PREVIEW_PROXY_ROOT", "previews.reintersect.com"],
    ["PREVIEW_PROXY_SERVICE_SECRET", "expected-secret"],
  ]),
);

describe("preview control configuration", () => {
  it.effect("fails closed for missing, malformed or incorrect service credentials", () =>
    Effect.gen(function* () {
      const results = yield* Effect.forEach(
        [undefined, "Bearer wrong-secret", "expected-secret", "Bearer expected-secret"],
        previewServiceAuthorized,
      );

      expect(results).toStrictEqual([false, false, false, true]);
    }).pipe(Effect.withConfigProvider(deployed)),
  );
});
