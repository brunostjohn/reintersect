import { describe, expect, it } from "@effect/vitest";
import { PosthogTestLayer } from "@reintersect/effect/test/posthog";
import { createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { ConfigProvider, Effect, Layer } from "effect";
import { chatModeFlag, isChatMode, withHistoryMode } from "#chatImport/chatMode";

const testLayer = Layer.mergeAll(createAllDbsLayer({ seed: true }), PosthogTestLayer);

const inPlaywright = Effect.withConfigProvider(
  ConfigProvider.fromMap(new Map([["IN_PLAYWRIGHT", "true"]])),
);

describe("chatModeFlag", () => {
  it.effect("keeps an import on archives while the chat flag is off", () =>
    Effect.gen(function* () {
      expect(yield* chatModeFlag(REINTERSECT_ORG_ID)).toBe(false);
    }).pipe(inPlaywright, Effect.provide(testLayer)),
  );

  it.effect("follows a pinned mode over the flag", () =>
    Effect.gen(function* () {
      expect(yield* chatModeFlag(REINTERSECT_ORG_ID).pipe(withHistoryMode("chat"))).toBe(true);
      expect(yield* chatModeFlag(REINTERSECT_ORG_ID).pipe(withHistoryMode("archive"))).toBe(false);
    }).pipe(inPlaywright, Effect.provide(testLayer)),
  );

  it("reads the mode an import was proposed in, not the flag", () => {
    expect(isChatMode({ historyMode: "chat" })).toBe(true);
    expect(isChatMode({ historyMode: "archive" })).toBe(false);
  });
});
