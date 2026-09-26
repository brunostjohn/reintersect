import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import {
  loadUsableCircleIds,
  resolveUsableCustomEmoji,
  usableCircleIds,
} from "./usableCustomEmoji";

interface StoredConversation {
  readonly memberId: string;
  readonly participants: ReadonlyArray<{ readonly memberId: string }>;
  readonly sharedWithMembers: ReadonlyArray<{ readonly memberId: string }>;
  readonly sharedWithCircles: ReadonlyArray<{ readonly teamId: string }>;
}

interface StoredMember {
  readonly id: string;
  readonly teamIds: ReadonlyArray<string>;
}

interface ConversationFixtureOptions {
  readonly conversation: StoredConversation | null;
  readonly members: ReadonlyArray<StoredMember>;
}

const conversationLayer = ({ conversation, members }: ConversationFixtureOptions) =>
  Layer.succeed(PrismaService, {
    memberAgentConversation: { findFirst: () => Effect.succeed(conversation) },
    member: {
      findMany: ({ where }: { where: { id: { in: ReadonlyArray<string> } } }) =>
        Effect.succeed(
          members
            .filter(({ id }) => where.id.in.includes(id))
            .map(({ id, teamIds }) => ({ id, teamMember: teamIds.map((teamId) => ({ teamId })) })),
        ),
    },
  } as never);

const conversationRow = (overrides: Partial<StoredConversation>): StoredConversation => ({
  memberId: "owner",
  participants: [],
  sharedWithMembers: [],
  sharedWithCircles: [],
  ...overrides,
});

describe("usableCircleIds", () => {
  it("keeps every owner circle when nobody else is in the conversation", () => {
    expect(usableCircleIds({ ownerCircleIds: ["a", "b", "a"], participantCircleIds: [] })).toEqual([
      "a",
      "b",
    ]);
  });

  it("keeps only the circles everyone belongs to", () => {
    expect(
      usableCircleIds({
        ownerCircleIds: ["a", "b", "c"],
        participantCircleIds: [
          ["b", "c", "d"],
          ["c", "b"],
        ],
      }),
    ).toEqual(["b", "c"]);
  });

  it("drops every circle when a participant shares none with the owner", () => {
    expect(usableCircleIds({ ownerCircleIds: ["a"], participantCircleIds: [["z"]] })).toEqual([]);
  });

  it("narrows to the circles the conversation is shared with", () => {
    expect(
      usableCircleIds({
        ownerCircleIds: ["a", "b"],
        participantCircleIds: [],
        sharedCircleIds: ["b", "z"],
      }),
    ).toEqual(["b"]);
  });
});

describe("loadUsableCircleIds", () => {
  it.effect("uses every owner circle for a private conversation", () =>
    Effect.gen(function* () {
      const circleIds = yield* loadUsableCircleIds({ conversationId: "c-1", orgId: "org-1" });

      expect(circleIds).toEqual(["a", "b"]);
    }).pipe(
      Effect.provide(
        conversationLayer({
          conversation: conversationRow({}),
          members: [{ id: "owner", teamIds: ["a", "b"] }],
        }),
      ),
    ),
  );

  it.effect("intersects the owner with participants and shared members", () =>
    Effect.gen(function* () {
      const circleIds = yield* loadUsableCircleIds({ conversationId: "c-1", orgId: "org-1" });

      expect(circleIds).toEqual(["b"]);
    }).pipe(
      Effect.provide(
        conversationLayer({
          conversation: conversationRow({
            participants: [{ memberId: "owner" }, { memberId: "p-1" }],
            sharedWithMembers: [{ memberId: "s-1" }],
          }),
          members: [
            { id: "owner", teamIds: ["a", "b", "c"] },
            { id: "p-1", teamIds: ["b", "c"] },
            { id: "s-1", teamIds: ["a", "b"] },
          ],
        }),
      ),
    ),
  );

  it.effect("ignores deactivated participants and finds no circles without a conversation", () =>
    Effect.gen(function* () {
      const withDeactivated = yield* loadUsableCircleIds({
        conversationId: "c-1",
        orgId: "org-1",
      }).pipe(
        Effect.provide(
          conversationLayer({
            conversation: conversationRow({ sharedWithMembers: [{ memberId: "gone" }] }),
            members: [{ id: "owner", teamIds: ["a"] }],
          }),
        ),
      );
      const missing = yield* loadUsableCircleIds({ conversationId: "c-2", orgId: "org-1" }).pipe(
        Effect.provide(conversationLayer({ conversation: null, members: [] })),
      );

      expect(withDeactivated).toEqual(["a"]);
      expect(missing).toEqual([]);
    }),
  );
});

describe("resolveUsableCustomEmoji", () => {
  const row = {
    id: "e-1",
    name: "shipit",
    aliases: [{ name: "ship" }],
    meaning: null,
    caption: "a squirrel",
    imageAnimated: null,
    team: { id: "a", name: "Design" },
  };

  it.effect("queries active workspace and in-scope circle emoji by name", () => {
    const findMany = vi.fn(() => Effect.succeed([row, { ...row, id: "e-2", name: "tada2" }]));

    return Effect.gen(function* () {
      const result = yield* resolveUsableCustomEmoji({
        orgId: "org-1",
        circleIds: ["a"],
        query: ":Ship:",
        limit: 1,
      });

      expect(result).toEqual({
        emoji: [
          {
            id: "e-1",
            name: "shipit",
            aliases: ["ship"],
            meaning: "a squirrel",
            source: { kind: "circle", id: "a", name: "Design" },
            animated: false,
          },
        ],
        truncated: true,
      });
      expect(findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            organizationId: "org-1",
            deletedAt: null,
            AND: [
              { OR: [{ teamId: null }, { teamId: { in: ["a"] } }] },
              {
                OR: [
                  { name: { contains: "Ship", mode: "insensitive" } },
                  { aliases: { some: { name: { contains: "Ship", mode: "insensitive" } } } },
                  { meaning: { contains: "Ship", mode: "insensitive" } },
                  { caption: { contains: "Ship", mode: "insensitive" } },
                ],
              },
            ],
          },
          orderBy: { name: "asc" },
          take: 2,
        }),
      );
    }).pipe(Effect.provide(Layer.succeed(PrismaService, { customEmoji: { findMany } } as never)));
  });

  it.effect("matches requested names against canonical names and aliases", () => {
    const findMany = vi.fn(() => Effect.succeed([row]));

    return Effect.gen(function* () {
      const result = yield* resolveUsableCustomEmoji({
        orgId: "org-1",
        circleIds: [],
        names: ["ship"],
        limit: 5,
      });

      expect(result.emoji.map(({ name, aliases }) => ({ name, aliases }))).toEqual([
        { name: "shipit", aliases: ["ship"] },
      ]);
      expect(findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            organizationId: "org-1",
            deletedAt: null,
            AND: [
              { OR: [{ teamId: null }, { teamId: { in: [] } }] },
              {
                OR: [{ name: { in: ["ship"] } }, { aliases: { some: { name: { in: ["ship"] } } } }],
              },
            ],
          },
          select: expect.objectContaining({ aliases: { select: { name: true } } }),
        }),
      );
    }).pipe(Effect.provide(Layer.succeed(PrismaService, { customEmoji: { findMany } } as never)));
  });
});
