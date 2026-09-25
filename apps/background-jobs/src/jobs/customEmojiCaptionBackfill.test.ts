import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { ConfigProvider, Effect, Layer, Option, Ref } from "effect";
import { vi } from "vitest";
import {
  enqueueCustomEmojiCaptionBackfill,
  UNCAPTIONED_CUSTOM_EMOJI_WHERE,
} from "#jobs/customEmojiCaptionBackfill";
import {
  CustomEmojiCaptionScheduler,
  type ScheduleCustomEmojiCaptionOptions,
} from "#services/customEmojiCaptionScheduling";

const ROWS = [
  { id: "emoji-1", image: "customEmoji/emoji-1/a.png" },
  { id: "emoji-2", image: "customEmoji/emoji-2/b.gif" },
];

const makeLayers = Effect.gen(function* () {
  const captions = yield* Ref.make<ReadonlyArray<ScheduleCustomEmojiCaptionOptions>>([]);
  const findMany = vi.fn(() => Effect.succeed(ROWS));
  const layer = Layer.merge(
    Layer.succeed(PrismaService, { customEmoji: { findMany } } as never),
    Layer.succeed(CustomEmojiCaptionScheduler, {
      scheduleCaption: (options) => Ref.update(captions, (current) => [...current, options]),
    }),
  );

  return { captions: Ref.get(captions), findMany, layer };
});

const withConfig = (entries: ReadonlyArray<readonly [string, string]>) =>
  Effect.withConfigProvider(ConfigProvider.fromMap(new Map(entries)));

describe("enqueueCustomEmojiCaptionBackfill", () => {
  it.effect("schedules the oldest transformed, uncaptioned, live emoji", () =>
    Effect.gen(function* () {
      const fixture = yield* makeLayers;

      const rows = yield* enqueueCustomEmojiCaptionBackfill(Option.none()).pipe(
        Effect.provide(fixture.layer),
        withConfig([]),
      );

      expect(rows).toEqual(ROWS);
      expect(yield* fixture.captions).toEqual(ROWS);
      expect(fixture.findMany).toHaveBeenCalledWith({
        where: UNCAPTIONED_CUSTOM_EMOJI_WHERE,
        orderBy: { createdAt: "asc" },
        select: { id: true, image: true },
        take: 500,
      });
    }),
  );

  it.effect("pages by id after the drain cursor", () =>
    Effect.gen(function* () {
      const fixture = yield* makeLayers;

      yield* enqueueCustomEmojiCaptionBackfill(
        Option.some({ customEmojiCaptions: "emoji-0" }),
      ).pipe(Effect.provide(fixture.layer), withConfig([]));

      expect(fixture.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { ...UNCAPTIONED_CUSTOM_EMOJI_WHERE, id: { gt: "emoji-0" } },
          orderBy: { id: "asc" },
        }),
      );
    }),
  );

  it.effect.each([
    { key: "ASSET_CAPTIONING_ENABLED", value: "false" },
    { key: "IN_PLAYWRIGHT", value: "true" },
  ] as const)("schedules nothing when $key is $value", ({ key, value }) =>
    Effect.gen(function* () {
      const fixture = yield* makeLayers;

      const rows = yield* enqueueCustomEmojiCaptionBackfill(Option.none()).pipe(
        Effect.provide(fixture.layer),
        withConfig([[key, value]]),
      );

      expect(rows).toEqual([]);
      expect(fixture.findMany).not.toHaveBeenCalled();
      expect(yield* fixture.captions).toEqual([]);
    }),
  );
});
