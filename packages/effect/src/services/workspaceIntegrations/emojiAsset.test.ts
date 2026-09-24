import { describe, expect, it } from "@effect/vitest";
import { ConfigProvider, Effect } from "effect";
import {
  reintersectEmojiImageTag,
  reintersectEmojiImageUrl,
} from "#services/workspaceIntegrations/emojiAsset";

const PRODUCTION_URL = "https://app.reintersect.com/brand/reintersect-emoji.png";

const atStage = (stage: string) =>
  Effect.withConfigProvider(ConfigProvider.fromMap(new Map([["APP_STAGE", stage]])));

describe("reintersectEmojiImageUrl", () => {
  it.effect("serves the asset from the production dashboard in production", () =>
    Effect.gen(function* () {
      const url = yield* reintersectEmojiImageUrl;

      expect(url).toBe(PRODUCTION_URL);
    }).pipe(atStage("production")),
  );

  it.effect(
    "serves the production asset on every other stage, since providers cannot reach them",
    () =>
      Effect.gen(function* () {
        const dev = yield* reintersectEmojiImageUrl.pipe(atStage("dev"));
        const local = yield* reintersectEmojiImageUrl.pipe(atStage("local-dev"));

        expect(dev).toBe(PRODUCTION_URL);
        expect(local).toBe(PRODUCTION_URL);
      }),
  );

  it.effect("needs no stage configuration at all", () =>
    Effect.gen(function* () {
      const url = yield* reintersectEmojiImageUrl;

      expect(url).toBe(PRODUCTION_URL);
    }).pipe(Effect.withConfigProvider(ConfigProvider.fromMap(new Map()))),
  );
});

describe("reintersectEmojiImageTag", () => {
  it.effect("renders an inline image GitHub's sanitizer keeps on the text baseline", () =>
    Effect.gen(function* () {
      const tag = yield* reintersectEmojiImageTag;

      expect(tag).toBe(`<img src="${PRODUCTION_URL}" height="16" alt="" align="absmiddle">`);
      expect(tag).not.toContain("width=");
    }),
  );
});
