import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { CurrentUser } from "@reintersect/effect/services";
import { Array, Effect, Exit, Layer, Order, pipe } from "effect";
import { AgentConversationContext } from "#ai/tools/conversationContext";
import { LIST_EMOJIS_LIMIT, ListEmojisLive } from "./listEmojis";

interface StoredEmoji {
  readonly id: string;
  readonly organizationId: string;
  readonly teamId: string | null;
  readonly name: string;
  readonly meaning: string | null;
  readonly caption: string | null;
  readonly imageAnimated: boolean | null;
  readonly deletedAt: Date | null;
  readonly aliases: ReadonlyArray<{ readonly name: string }>;
}

interface NamedBranch {
  readonly name?: { readonly in?: ReadonlyArray<string> };
  readonly aliases?: { readonly some: { readonly name: { readonly in?: ReadonlyArray<string> } } };
}

interface EmojiWhere {
  readonly organizationId: string;
  readonly deletedAt: null;
  readonly AND: readonly [
    {
      readonly OR: readonly [unknown, { readonly teamId: { readonly in: ReadonlyArray<string> } }];
    },
    ...ReadonlyArray<{ readonly OR: ReadonlyArray<NamedBranch> }>,
  ];
}

interface FixtureOptions {
  readonly emojis: ReadonlyArray<StoredEmoji>;
  readonly participantTeamIds?: ReadonlyArray<string>;
}

const CIRCLE_NAMES: Record<string, string> = { design: "Design", eng: "Engineering" };

const stored = (overrides: Partial<StoredEmoji> & { id: string; name: string }): StoredEmoji => ({
  organizationId: "org-1",
  teamId: null,
  meaning: null,
  caption: null,
  imageAnimated: null,
  deletedAt: null,
  aliases: [],
  ...overrides,
});

const answersNamed = (emoji: StoredEmoji, branches: ReadonlyArray<NamedBranch>) => {
  const wanted = branches.flatMap((branch) => [
    ...(branch.name?.in ?? []),
    ...(branch.aliases?.some.name.in ?? []),
  ]);

  return (
    wanted.length === 0 ||
    wanted.includes(emoji.name) ||
    emoji.aliases.some(({ name }) => wanted.includes(name))
  );
};

const fixture = ({ emojis, participantTeamIds }: FixtureOptions) =>
  Effect.gen(function* () {
    const members = [
      { id: "member-1", teamMember: [{ teamId: "design" }, { teamId: "eng" }] },
      ...(participantTeamIds === undefined
        ? []
        : [{ id: "member-2", teamMember: participantTeamIds.map((teamId) => ({ teamId })) }]),
    ];
    const conversation = {
      memberId: "member-1",
      participants: [],
      sharedWithMembers: participantTeamIds === undefined ? [] : [{ memberId: "member-2" }],
      sharedWithCircles: [],
    };
    const findMany = ({ where, take }: { where: EmojiWhere; take: number }) => {
      const [circles, ...named] = where.AND;

      return Effect.succeed(
        pipe(
          emojis,
          Array.filter(
            (emoji) =>
              emoji.organizationId === where.organizationId &&
              emoji.deletedAt === null &&
              (emoji.teamId === null || circles.OR[1].teamId.in.includes(emoji.teamId)) &&
              named.every((condition) => answersNamed(emoji, condition.OR)),
          ),
          Array.sort(Order.mapInput(Order.string, (emoji: StoredEmoji) => emoji.name)),
          Array.take(take),
          Array.map((emoji) => ({
            ...emoji,
            team:
              emoji.teamId === null
                ? null
                : { id: emoji.teamId, name: CIRCLE_NAMES[emoji.teamId] ?? emoji.teamId },
          })),
        ),
      );
    };

    return Layer.mergeAll(
      Layer.succeed(PrismaService, {
        memberAgentConversation: { findFirst: () => Effect.succeed(conversation) },
        member: { findMany: () => Effect.succeed(members) },
        customEmoji: { findMany },
      } as never),
      Layer.succeed(CurrentUser, { memberId: "member-1", orgId: "org-1", userId: "user-1" }),
      Layer.succeed(AgentConversationContext, {
        conversationId: "c-1",
        todoSemaphore: yield* Effect.makeSemaphore(1),
      } as never),
    );
  });

const withFixture = <A, E, R>(options: FixtureOptions, effect: Effect.Effect<A, E, R>) =>
  Effect.flatMap(fixture(options), (layer) => Effect.provide(effect, layer));

const catalogue = [
  stored({ id: "e-1", name: "shipit", meaning: "we shipped", caption: "a squirrel" }),
  stored({ id: "e-2", name: "figma", teamId: "design", caption: "a pen tool" }),
  stored({ id: "e-3", name: "oncall", teamId: "eng", imageAnimated: true }),
  stored({ id: "e-4", name: "gone", deletedAt: new Date("2026-09-01T00:00:00Z") }),
  stored({ id: "e-5", name: "elsewhere", organizationId: "org-2" }),
];

describe("ListEmojis", () => {
  it.effect("lists workspace emoji and every owner circle in a private conversation", () =>
    withFixture(
      { emojis: catalogue },
      Effect.gen(function* () {
        const result = yield* ListEmojisLive({});

        expect(result).toStrictEqual({
          emoji: [
            {
              name: "figma",
              aliases: [],
              meaning: "a pen tool",
              source: { kind: "circle", id: "design", name: "Design" },
              animated: false,
            },
            {
              name: "oncall",
              aliases: [],
              meaning: null,
              source: { kind: "circle", id: "eng", name: "Engineering" },
              animated: true,
            },
            {
              name: "shipit",
              aliases: [],
              meaning: "we shipped",
              source: { kind: "workspace" },
              animated: false,
            },
          ],
          unknown: [],
          truncated: false,
        });
      }),
    ),
  );

  it.effect("drops circle emoji a shared member cannot see", () =>
    withFixture(
      { emojis: catalogue, participantTeamIds: ["eng"] },
      Effect.gen(function* () {
        const result = yield* ListEmojisLive({});

        expect(result.emoji.map(({ name }) => name)).toEqual(["oncall", "shipit"]);
      }),
    ),
  );

  it.effect("returns several named emoji in the order asked and reports unknown names", () =>
    withFixture(
      { emojis: catalogue },
      Effect.gen(function* () {
        const result = yield* ListEmojisLive({
          names: [":shipit:", "gone", "Figma", ":nope:", "shipit"],
        });

        expect(result.emoji.map(({ name }) => name)).toEqual(["shipit", "figma"]);
        expect(result.unknown).toEqual(["gone", "nope"]);
        expect(result.truncated).toBe(false);
      }),
    ),
  );

  it.effect("answers a requested alias with its canonical emoji once", () =>
    withFixture(
      {
        emojis: [
          stored({ id: "e-1", name: "shipit", aliases: [{ name: "ship" }, { name: "ship+it" }] }),
          stored({ id: "e-2", name: "figma" }),
        ],
      },
      Effect.gen(function* () {
        const result = yield* ListEmojisLive({ names: [":ship:", "shipit", "ship+it", "nope"] });

        expect(result.emoji).toStrictEqual([
          {
            name: "shipit",
            aliases: ["ship", "ship+it"],
            meaning: null,
            source: { kind: "workspace" },
            animated: false,
          },
        ]);
        expect(result.unknown).toEqual(["nope"]);
      }),
    ),
  );

  it.effect("reports a named circle emoji outside the conversation's circles as unknown", () =>
    withFixture(
      { emojis: catalogue, participantTeamIds: ["eng"] },
      Effect.gen(function* () {
        const result = yield* ListEmojisLive({ names: ["figma", "oncall"] });

        expect(result.emoji.map(({ name }) => name)).toEqual(["oncall"]);
        expect(result.unknown).toEqual(["figma"]);
      }),
    ),
  );

  it.effect("caps the list and flags truncation", () =>
    withFixture(
      {
        emojis: Array.makeBy(LIST_EMOJIS_LIMIT + 5, (index) =>
          stored({ id: `e-${index}`, name: `emoji${String(index).padStart(3, "0")}` }),
        ),
      },
      Effect.gen(function* () {
        const result = yield* ListEmojisLive({});

        expect(result.emoji).toHaveLength(LIST_EMOJIS_LIMIT);
        expect(result.truncated).toBe(true);
      }),
    ),
  );

  it.effect("fails outside a conversation", () =>
    Effect.gen(function* () {
      const layer = yield* fixture({ emojis: catalogue });
      const exit = yield* ListEmojisLive({}).pipe(
        Effect.provideService(AgentConversationContext, { conversationId: undefined } as never),
        Effect.provide(layer),
        Effect.exit,
      );

      expect(Exit.isFailure(exit)).toBe(true);
    }),
  );

  it.effect("lists a circle scope given by the caller without a conversation", () =>
    Effect.gen(function* () {
      const layer = yield* fixture({ emojis: catalogue });
      const result = yield* ListEmojisLive({}).pipe(
        Effect.provideService(AgentConversationContext, { emojiCircleIds: ["eng"] } as never),
        Effect.provide(layer),
      );

      expect(result.emoji.map(({ name }) => name)).toEqual(["oncall", "shipit"]);
    }),
  );
});
