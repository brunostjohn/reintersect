import { describe, expect, it } from "@effect/vitest";
import {
  BOT_FEED_MAX_HUMAN_AUTHORS,
  BOT_FEED_MIN_BOT_SHARE,
  BOT_FEED_MIN_SAMPLED_MESSAGES,
} from "@reintersect/slack-export/grouping";
import {
  SLACK_BOT_FEED_MAX_HUMAN_AUTHORS,
  SLACK_BOT_FEED_MIN_BOT_SHARE,
  SLACK_BOT_FEED_MIN_SAMPLED_MESSAGES,
} from "@reintersect/zero/mutations";
import { ConfigProvider, Effect, Option } from "effect";
import {
  SLACK_GROUPING_NAMING_DEFAULT_MODEL,
  SLACK_GROUPING_NAMING_DEFAULT_PROVIDER_ORDER,
  slackGroupingConfig,
} from "#slackImport/grouping/config";

const readConfig = (entries: ReadonlyArray<readonly [string, string]>) =>
  slackGroupingConfig.pipe(Effect.withConfigProvider(ConfigProvider.fromMap(new Map(entries))));

describe("slackGroupingConfig", () => {
  it.effect("pins the default naming model to its provider and escalates with Jev", () =>
    Effect.gen(function* () {
      const config = yield* readConfig([]);

      expect(config.namingModel).toBe(SLACK_GROUPING_NAMING_DEFAULT_MODEL);
      expect(config.namingProviderOrder).toEqual(
        Option.some(SLACK_GROUPING_NAMING_DEFAULT_PROVIDER_ORDER),
      );
      expect(config.classifier).toBe("jev");
    }),
  );

  it.effect("leaves another naming model to OpenRouter routing unless a provider is set", () =>
    Effect.gen(function* () {
      const unpinned = yield* readConfig([
        ["AI_SLACK_GROUPING_NAMING_MODEL", "google/gemini-3.5-flash"],
      ]);
      const pinned = yield* readConfig([
        ["AI_SLACK_GROUPING_NAMING_MODEL", "google/gemini-3.5-flash"],
        ["AI_SLACK_GROUPING_NAMING_PROVIDER", "google-vertex, google-ai-studio"],
      ]);

      expect(unpinned.namingProviderOrder).toEqual(Option.none());
      expect(pinned.namingProviderOrder).toEqual(
        Option.some(["google-vertex", "google-ai-studio"]),
      );
    }),
  );
});

describe("bot feed evidence thresholds", () => {
  it("match between grouping and the confirm mutation", () => {
    expect([
      SLACK_BOT_FEED_MIN_SAMPLED_MESSAGES,
      SLACK_BOT_FEED_MIN_BOT_SHARE,
      SLACK_BOT_FEED_MAX_HUMAN_AUTHORS,
    ]).toEqual([BOT_FEED_MIN_SAMPLED_MESSAGES, BOT_FEED_MIN_BOT_SHARE, BOT_FEED_MAX_HUMAN_AUTHORS]);
  });
});
