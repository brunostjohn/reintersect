import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { CurrentUser } from "@reintersect/effect/services";
import { Array, Effect, Exit, Layer } from "effect";
import { vi } from "vitest";
import { CustomEmojiNotFoundError } from "#emoji/lookupCustomEmoji";
import { AgentConversationContext } from "./conversationContext";
import { LOOKUP_EMOJI_TEXT_ONLY_NOTE, LookupEmojiLive } from "./lookupEmoji";
import { AssetViewContext } from "./viewAsset";

interface StoredEmoji {
  readonly id: string;
  readonly organizationId: string;
  readonly teamId: string | null;
  readonly name: string;
  readonly activeName: string | null;
  readonly meaning: string | null;
  readonly caption: string | null;
  readonly image: string;
  readonly imageAnimated: boolean | null;
  readonly imageTransformedAt: Date | null;
  readonly deletedAt: Date | null;
  readonly aliases: ReadonlyArray<{ readonly name: string }>;
}

interface FixtureOptions {
  readonly emojis: ReadonlyArray<StoredEmoji>;
  readonly inputModalities: ReadonlyArray<string>;
  readonly circleName?: string | null;
  readonly emojiCircleIds?: ReadonlyArray<string>;
}

type Condition = Record<string, unknown>;

const stored = (overrides: Partial<StoredEmoji> & { id: string; name: string }): StoredEmoji => ({
  organizationId: "org-1",
  teamId: null,
  activeName: overrides.name,
  meaning: null,
  caption: null,
  image: `emoji/${overrides.id}.png`,
  imageAnimated: null,
  imageTransformedAt: null,
  deletedAt: null,
  aliases: [],
  ...overrides,
});

const matchesEntry = (emoji: StoredEmoji, [key, expected]: readonly [string, unknown]) => {
  if (key === "deletedAt") return (emoji.deletedAt === null) === (expected === null);
  if (key === "aliases") {
    return emoji.aliases.some(
      ({ name }) => name === (expected as { some: { name: string } }).some.name,
    );
  }

  return emoji[key as keyof StoredEmoji] === expected;
};

const fixture = ({
  emojis,
  inputModalities,
  circleName = null,
  emojiCircleIds,
}: FixtureOptions) => {
  const findMany = vi.fn(
    ({ where }: { where: { organizationId: string; OR: ReadonlyArray<Condition> } }) =>
      Effect.succeed(
        emojis.filter(
          (emoji) =>
            emoji.organizationId === where.organizationId &&
            where.OR.some((condition) =>
              Object.entries(condition).every((entry) => matchesEntry(emoji, entry)),
            ),
        ),
      ),
  );
  const findFirst = vi.fn(() => Effect.succeed(circleName === null ? null : { name: circleName }));

  return {
    findMany,
    layer: Layer.mergeAll(
      Layer.succeed(PrismaService, {
        customEmoji: { findMany },
        team: { findFirst },
      } as never),
      Layer.succeed(CurrentUser, { memberId: "member-1", orgId: "org-1", userId: "user-1" }),
      Layer.succeed(AssetViewContext, { codingEnabled: false, inputModalities }),
      Layer.succeed(AgentConversationContext, { emojiCircleIds } as never),
    ),
  };
};

const partyParrot = stored({ id: "e-1", name: "partyparrot", meaning: "we shipped" });

const shipIt = stored({ id: "e-2", name: "shipit", caption: "a squirrel" });

const lookupOne = (emoji: string) =>
  LookupEmojiLive({ emojis: [emoji] }).pipe(Effect.map(({ results }) => results[0]));

describe("LookupEmoji", () => {
  it.effect("looks up several emoji in one call, in the order asked", () => {
    const test = fixture({ emojis: [partyParrot, shipIt], inputModalities: ["text", "image"] });

    return Effect.gen(function* () {
      const result = yield* LookupEmojiLive({ emojis: [":partyparrot:", "custom:e-2"] });

      expect(result).toStrictEqual({
        results: [
          {
            reference: ":partyparrot:",
            id: "e-1",
            name: "partyparrot",
            aliases: [],
            description: "we shipped",
            describedBy: "team",
            animated: false,
            source: { kind: "workspace" },
            removed: false,
            delivery: "native",
          },
          {
            reference: "custom:e-2",
            id: "e-2",
            name: "shipit",
            aliases: [],
            description: "a squirrel",
            describedBy: "generated",
            animated: false,
            source: { kind: "workspace" },
            removed: false,
            delivery: "native",
          },
        ],
        notFound: [],
      });
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("resolves an alias to the canonical emoji and lists its aliases", () => {
    const test = fixture({
      emojis: [{ ...shipIt, aliases: [{ name: "ship" }, { name: "ship.it" }] }],
      inputModalities: ["text"],
    });

    return Effect.gen(function* () {
      const result = yield* lookupOne(":ship:");

      expect(result).toMatchObject({
        reference: ":ship:",
        id: "e-2",
        name: "shipit",
        aliases: ["ship", "ship.it"],
      });
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("lists references that match nothing without failing the rest", () => {
    const test = fixture({ emojis: [partyParrot], inputModalities: ["image"] });

    return Effect.gen(function* () {
      const result = yield* LookupEmojiLive({ emojis: [":tada:", "partyparrot", "custom:e-404"] });

      expect(result.results.map(({ reference, id }) => ({ reference, id }))).toStrictEqual([
        { reference: "partyparrot", id: "e-1" },
      ]);
      expect(result.notFound).toStrictEqual([":tada:", "custom:e-404"]);
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("falls back to the description with a note for text-only models", () => {
    const test = fixture({ emojis: [partyParrot, shipIt], inputModalities: ["text"] });

    return Effect.gen(function* () {
      const result = yield* LookupEmojiLive({ emojis: ["custom:e-1", "shipit"] });

      expect(result.results).toMatchObject([
        { id: "e-1", delivery: "text", note: LOOKUP_EMOJI_TEXT_ONLY_NOTE },
        { id: "e-2", delivery: "text", note: LOOKUP_EMOJI_TEXT_ONLY_NOTE },
      ]);
    }).pipe(Effect.provide(test.layer));
  });

  it.effect.each([
    { emoji: ":tada:", reference: "tada" },
    { emoji: "missing", reference: "missing" },
    { emoji: "custom:e-404", reference: "e-404" },
  ])("fails when $emoji is the only reference and matches nothing", ({ emoji, reference }) => {
    const test = fixture({ emojis: [partyParrot], inputModalities: ["image"] });

    return Effect.gen(function* () {
      const exit = yield* Effect.exit(LookupEmojiLive({ emojis: [emoji] }));

      expect(exit).toStrictEqual(Exit.fail(new CustomEmojiNotFoundError({ reference })));
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("fails with the first reference when every reference is unknown", () => {
    const test = fixture({ emojis: [partyParrot], inputModalities: ["image"] });

    return Effect.gen(function* () {
      const exit = yield* Effect.exit(LookupEmojiLive({ emojis: [":nope:", ":tada:"] }));

      expect(exit).toStrictEqual(Exit.fail(new CustomEmojiNotFoundError({ reference: "nope" })));
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("never resolves an emoji from another workspace", () => {
    const test = fixture({
      emojis: [{ ...partyParrot, organizationId: "org-2" }],
      inputModalities: ["image"],
    });

    return Effect.gen(function* () {
      const error = yield* Effect.flip(LookupEmojiLive({ emojis: ["partyparrot"] }));

      expect(error._tag).toBe("CustomEmojiNotFoundError");
      expect(test.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ organizationId: "org-1" }) }),
      );
    }).pipe(Effect.provide(test.layer));
  });

  it.effect.each([
    { meaning: "we shipped", caption: "a parrot", description: "we shipped", describedBy: "team" },
    { meaning: null, caption: "a parrot", description: "a parrot", describedBy: "generated" },
    { meaning: null, caption: null, description: null, describedBy: "none" },
  ])("describes the emoji by $describedBy", ({ meaning, caption, description, describedBy }) => {
    const test = fixture({
      emojis: [{ ...partyParrot, meaning, caption }],
      inputModalities: ["text"],
    });

    return Effect.gen(function* () {
      const result = yield* lookupOne("partyparrot");

      expect(result).toMatchObject({ description, describedBy });
    }).pipe(Effect.provide(test.layer));
  });

  it.effect(
    "keeps a circle emoji's circle name hidden when the caller cannot see the circle",
    () => {
      const test = fixture({
        emojis: [{ ...partyParrot, teamId: "circle-1" }],
        inputModalities: ["text"],
      });

      return Effect.gen(function* () {
        const result = yield* lookupOne("partyparrot");

        expect(result?.source).toStrictEqual({ kind: "circle", id: "circle-1", name: null });
      }).pipe(Effect.provide(test.layer));
    },
  );

  it.effect("names the circle when the caller can see it", () => {
    const test = fixture({
      emojis: [{ ...partyParrot, teamId: "circle-1" }],
      inputModalities: ["text"],
      circleName: "Design",
    });

    return Effect.gen(function* () {
      const result = yield* lookupOne("partyparrot");

      expect(result?.source).toStrictEqual({ kind: "circle", id: "circle-1", name: "Design" });
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("treats another circle's emoji as not found when the lookup is scoped", () => {
    const test = fixture({
      emojis: [
        { ...partyParrot, teamId: "circle-1" },
        { ...shipIt, teamId: "circle-2" },
        stored({ id: "e-3", name: "wave" }),
      ],
      inputModalities: ["text"],
      emojiCircleIds: ["circle-1"],
    });

    return Effect.gen(function* () {
      const result = yield* LookupEmojiLive({ emojis: ["partyparrot", "shipit", "wave"] });

      expect(Array.map(result.results, ({ id }) => id)).toStrictEqual(["e-1", "e-3"]);
      expect(result.notFound).toStrictEqual(["shipit"]);
      expect(yield* Effect.exit(lookupOne("custom:e-2"))).toStrictEqual(
        Exit.fail(new CustomEmojiNotFoundError({ reference: "e-2" })),
      );
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("resolves every circle's emoji when the lookup is not scoped", () => {
    const test = fixture({
      emojis: [{ ...shipIt, teamId: "circle-2" }],
      inputModalities: ["text"],
    });

    return Effect.gen(function* () {
      const result = yield* lookupOne("shipit");

      expect(result?.id).toBe("e-2");
    }).pipe(Effect.provide(test.layer));
  });
});
