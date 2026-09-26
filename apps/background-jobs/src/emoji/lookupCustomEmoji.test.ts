import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect, Exit, Layer } from "effect";
import { vi } from "vitest";
import { CustomEmojiNotFoundError, resolveCustomEmojiReference } from "#emoji/lookupCustomEmoji";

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

type Condition = Record<string, unknown>;

const stored = (overrides: Partial<StoredEmoji> & { id: string; name: string }): StoredEmoji => ({
  organizationId: "org-1",
  teamId: null,
  activeName: overrides.deletedAt ? null : overrides.name,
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

const matchesCondition = (emoji: StoredEmoji, condition: Condition) =>
  Object.entries(condition).every((entry) => matchesEntry(emoji, entry));

const prismaLayer = (emojis: ReadonlyArray<StoredEmoji>, circleName: string | null = null) => {
  const findFirst = vi.fn(() => Effect.succeed(circleName === null ? null : { name: circleName }));
  const findMany = vi.fn(
    ({ where }: { where: { organizationId: string; OR: ReadonlyArray<Condition> } }) =>
      Effect.succeed(
        emojis.filter(
          (emoji) =>
            emoji.organizationId === where.organizationId &&
            where.OR.some((condition) => matchesCondition(emoji, condition)),
        ),
      ),
  );

  return {
    findFirst,
    findMany,
    layer: Layer.succeed(PrismaService, {
      customEmoji: { findMany },
      team: { findFirst },
    } as never),
  };
};

const subject = { memberId: "member-1", orgId: "org-1", userId: "user-1" };

const lookup = (reference: string) =>
  resolveCustomEmojiReference({ orgId: "org-1", reference, subject });

describe("resolveCustomEmojiReference", () => {
  it.effect("strips colons and whitespace and prefers the active name", () => {
    const { layer, findMany } = prismaLayer([
      stored({ id: "PartyParrot", name: "other", meaning: "id collision" }),
      stored({ id: "e-1", name: "partyparrot", meaning: "we shipped", imageAnimated: true }),
    ]);

    return Effect.gen(function* () {
      const resolved = yield* lookup("  :PartyParrot: ");

      expect(resolved).toMatchObject({
        id: "e-1",
        name: "partyparrot",
        meaning: "we shipped",
        describedBy: "team",
        animated: true,
        removed: false,
        source: { kind: "workspace" },
      });
      expect(findMany).toHaveBeenCalledTimes(1);
    }).pipe(Effect.provide(layer));
  });

  it.effect("treats a custom: prefix as an id", () => {
    const { layer } = prismaLayer([
      stored({ id: "e-2", name: "cheers", caption: "two glasses clinking" }),
      stored({ id: "cheers", name: "decoy" }),
    ]);

    return Effect.gen(function* () {
      const resolved = yield* lookup("custom:e-2");

      expect(resolved).toMatchObject({
        id: "e-2",
        meaning: "two glasses clinking",
        describedBy: "generated",
      });
    }).pipe(Effect.provide(layer));
  });

  it.effect("falls back to an id and then to the most recently removed name", () => {
    const { layer } = prismaLayer([
      stored({ id: "e-old", name: "retired", deletedAt: new Date("2026-01-01") }),
      stored({ id: "e-new", name: "retired", deletedAt: new Date("2026-02-01") }),
      stored({ id: "Mixed-Case-Id", name: "other" }),
    ]);

    return Effect.gen(function* () {
      const removed = yield* lookup(":retired:");
      const byId = yield* lookup("Mixed-Case-Id");

      expect(removed).toMatchObject({ id: "e-new", removed: true, describedBy: "none" });
      expect(byId.id).toBe("Mixed-Case-Id");
    }).pipe(Effect.provide(layer));
  });

  it.effect("resolves a live alias to its emoji and reports every alias", () => {
    const { layer, findMany } = prismaLayer([
      stored({
        id: "e-5",
        name: "shipit",
        meaning: "Shipped and celebrating",
        aliases: [{ name: "ship" }, { name: "sh.ip+" }],
      }),
    ]);

    return Effect.gen(function* () {
      const resolved = yield* lookup(":ship:");

      expect(resolved).toMatchObject({
        id: "e-5",
        name: "shipit",
        aliases: ["ship", "sh.ip+"],
        meaning: "Shipped and celebrating",
        removed: false,
      });
      expect(findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            organizationId: "org-1",
            OR: [
              { id: "ship" },
              { activeName: "ship" },
              { aliases: { some: { name: "ship" } }, deletedAt: null },
              { name: "ship", deletedAt: { not: null } },
            ],
          },
        }),
      );
    }).pipe(Effect.provide(layer));
  });

  it.effect("prefers an active name over an alias and an alias over a removed name", () => {
    const { layer } = prismaLayer([
      stored({ id: "e-removed", name: "ship", deletedAt: new Date("2026-02-01") }),
      stored({ id: "e-aliased", name: "shipit", aliases: [{ name: "ship" }, { name: "boat" }] }),
      stored({ id: "e-boat", name: "boat" }),
      stored({
        id: "e-retired",
        name: "retiredalias",
        deletedAt: new Date("2026-03-01"),
        aliases: [{ name: "oldship" }],
      }),
    ]);

    return Effect.gen(function* () {
      const viaAlias = yield* lookup("ship");
      const viaName = yield* lookup("boat");
      const exit = yield* Effect.exit(lookup("oldship"));

      expect(viaAlias.id).toBe("e-aliased");
      expect(viaName.id).toBe("e-boat");
      expect(exit).toEqual(Exit.fail(new CustomEmojiNotFoundError({ reference: "oldship" })));
    }).pipe(Effect.provide(layer));
  });

  it.effect("never returns another organization's emoji", () => {
    const { layer } = prismaLayer([
      stored({ id: "e-3", name: "secret", organizationId: "org-2", meaning: "theirs" }),
    ]);

    return Effect.gen(function* () {
      const exit = yield* Effect.exit(lookup(":secret:"));

      expect(exit).toEqual(Exit.fail(new CustomEmojiNotFoundError({ reference: "secret" })));
    }).pipe(Effect.provide(layer));
  });

  it.effect("names a circle only when the subject can access it", () => {
    const hidden = prismaLayer([stored({ id: "e-4", name: "circlejoke", teamId: "team-1" })]);
    const visible = prismaLayer(
      [stored({ id: "e-4", name: "circlejoke", teamId: "team-1" })],
      "Design",
    );

    return Effect.gen(function* () {
      const inaccessible = yield* lookup("circlejoke").pipe(Effect.provide(hidden.layer));
      const accessible = yield* lookup("circlejoke").pipe(Effect.provide(visible.layer));

      expect(inaccessible.source).toEqual({ kind: "circle", id: "team-1", name: null });
      expect(accessible.source).toEqual({ kind: "circle", id: "team-1", name: "Design" });
      expect(hidden.findFirst).toHaveBeenCalledWith({
        where: expect.objectContaining({ id: "team-1", orgId: "org-1" }),
        select: { name: true },
      });
    });
  });
});
