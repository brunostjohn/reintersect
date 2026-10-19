import type { Prisma, PrismaClient } from "@reintersect/database/generatedClient";
import { describe, expect, it } from "@effect/vitest";
import { PrismaClientService, PrismaService } from "@reintersect/database/effect";
import { Array, Effect } from "effect";
import { vi } from "vitest";
import { anchorEntryId } from "#circleChat/rows";
import { deterministicUlid } from "#ulid";
import { writeSeedConversationSurfaces } from "./circleChat";

const CREATED_AT = new Date("2026-10-01T09:00:00.000Z");
const REPLIED_AT = new Date("2026-10-02T09:00:00.000Z");
const EXTERNAL_REPLIED_AT = new Date("2026-10-03T09:00:00.000Z");

const post = (id: string) => ({
  id,
  teamId: "circle",
  createdAt: CREATED_AT,
  fromChat: false,
  appStreamId: null as string | null,
  promotedAt: null as Date | null,
  title: { content: [{ content: [{ text: "  Hello   world  " }] }] } as unknown,
  aiGeneratedTitle: "Fallback",
  author: { kind: "member", memberId: "member" as string | null },
  team: { kind: "chat", connectPeer: null },
  feedEvent: { id: deterministicUlid(CREATED_AT.getTime(), id) },
});

interface ReplyOptions {
  postId: string;
  authorId: string;
  count: number;
  at: Date;
}

const reply = ({ postId, authorId, count, at }: ReplyOptions) => ({
  postId,
  authorId,
  _count: { _all: count },
  _max: { createdAt: at },
});

const fixture = (posts: ReturnType<typeof post>[], replies: ReturnType<typeof reply>[] = []) => {
  const cards = vi
    .fn<(args: Prisma.ConversationCardCreateManyArgs) => Promise<{ count: number }>>()
    .mockResolvedValue({ count: 0 });
  const members = vi
    .fn<(args: Prisma.ConversationMemberCreateManyArgs) => Promise<{ count: number }>>()
    .mockResolvedValue({ count: 0 });
  const anchors = vi
    .fn<(args: Prisma.CircleStreamEntryCreateManyArgs) => Promise<{ count: number }>>()
    .mockResolvedValue({ count: 0 });
  const groupBy = vi
    .fn()
    .mockImplementation((args: { where: { postId: { in: string[] } } }) =>
      Promise.resolve(replies.filter(({ postId }) => args.where.postId.in.includes(postId))),
    );
  const actors = vi.fn().mockResolvedValue([
    { id: "actor", kind: "member", memberId: "member" },
    { id: "other", kind: "member", memberId: "other-member" },
    { id: "external", kind: "integration", memberId: null },
  ]);
  const execute = vi.fn<(sql: Prisma.Sql) => Promise<number>>().mockResolvedValue(1);
  const ensureHead = vi.fn().mockResolvedValue([{ created: 0 }]);
  const db = {
    teamMessageBoardPost: { findMany: vi.fn().mockResolvedValue(posts) },
    teamMessageBoardPostComment: { groupBy },
    actor: { findMany: actors },
    conversationCard: { createMany: cards },
    conversationMember: { createMany: members },
    circleStreamEntry: { createMany: anchors },
    $queryRaw: ensureHead,
    $executeRaw: execute,
  } as unknown as PrismaClient;

  return {
    cards,
    members,
    anchors,
    groupBy,
    actors,
    execute,
    ensureHead,
    run: writeSeedConversationSurfaces(["circle"]).pipe(
      Effect.provide(PrismaService.Default),
      Effect.provideService(PrismaClientService, db),
    ),
  };
};

describe("writeSeedConversationSurfaces", () => {
  it.effect(
    "batches visible posts while retaining participant counts, titles, and latest reply times",
    () =>
      Effect.gen(function* () {
        const ordinary = post("ordinary");
        const promoted = {
          ...post("promoted"),
          appStreamId: "stream",
          promotedAt: CREATED_AT,
          title: null,
        };
        const hidden = { ...post("hidden"), appStreamId: "stream" };
        const f = fixture(
          [ordinary, promoted, hidden],
          [
            reply({ postId: "ordinary", authorId: "actor", count: 2, at: REPLIED_AT }),
            reply({ postId: "ordinary", authorId: "other", count: 3, at: REPLIED_AT }),
            reply({ postId: "ordinary", authorId: "external", count: 1, at: EXTERNAL_REPLIED_AT }),
          ],
        );
        yield* f.run;

        expect(f.groupBy).toHaveBeenCalledExactlyOnceWith({
          by: ["postId", "authorId"],
          where: { postId: { in: ["ordinary", "promoted"] }, internal: false },
          _count: { _all: true },
          _max: { createdAt: true },
        });
        expect(f.cards).toHaveBeenCalledTimes(1);
        expect(f.cards.mock.calls[0][0]).toMatchObject({
          skipDuplicates: true,
          data: [
            {
              id: "ordinary",
              titleText: "Hello world",
              titleSource: "person",
              lastMessageAt: EXTERNAL_REPLIED_AT,
            },
            {
              id: "promoted",
              titleText: "Fallback",
              titleSource: "machine",
              lastMessageAt: CREATED_AT,
            },
          ],
        });
        expect(f.members.mock.calls[0][0]).toMatchObject({
          skipDuplicates: true,
          data: [
            { postId: "ordinary", memberId: "member", messageCount: 3, lastMessageAt: REPLIED_AT },
            {
              postId: "ordinary",
              memberId: "other-member",
              messageCount: 3,
              lastMessageAt: REPLIED_AT,
            },
            { postId: "promoted", memberId: "member", messageCount: 1, lastMessageAt: CREATED_AT },
          ],
        });
        expect(f.anchors).toHaveBeenCalledTimes(1);
        expect(f.anchors.mock.calls[0][0].skipDuplicates).toBe(true);
        expect(f.ensureHead).toHaveBeenCalledTimes(1);
        expect(f.execute).toHaveBeenCalledTimes(1);
        expect(f.execute.mock.calls[0][0].values).toContain(
          [ordinary, promoted]
            .map(({ feedEvent }) => anchorEntryId(feedEvent.id))
            .sort()
            .at(-1),
        );
      }),
  );

  it.effect(
    "keeps chat-derived and posts-circle conversations unanchored and excludes nonmember authors",
    () =>
      Effect.gen(function* () {
        const f = fixture([
          { ...post("derived"), fromChat: true, author: { kind: "agent", memberId: null } },
          { ...post("posts"), team: { kind: "posts", connectPeer: null } },
        ]);
        yield* f.run;

        expect(f.cards).toHaveBeenCalledTimes(1);
        expect(f.members.mock.calls[0][0].data).toEqual([
          expect.objectContaining({ postId: "posts", memberId: "member" }),
        ]);
        expect(f.anchors).not.toHaveBeenCalled();
        expect(f.execute).not.toHaveBeenCalled();
        expect(f.actors).not.toHaveBeenCalled();
      }),
  );

  it.effect("bounds batch sizes and advances a shared circle only once", () =>
    Effect.gen(function* () {
      const f = fixture(Array.makeBy(1001, (index) => post(`post-${index}`)));
      yield* f.run;

      expect(f.groupBy).toHaveBeenCalledTimes(3);
      expect(f.cards.mock.calls.map(([args]) => Array.ensure(args.data).length)).toEqual([
        500, 500, 1,
      ]);
      expect(f.members.mock.calls.map(([args]) => Array.ensure(args.data).length)).toEqual([
        500, 500, 1,
      ]);
      expect(f.anchors.mock.calls.map(([args]) => Array.ensure(args.data).length)).toEqual([
        500, 500, 1,
      ]);
      expect(f.execute).toHaveBeenCalledTimes(1);
    }),
  );

  it.effect("does no participant reads or writes when there are no visible posts", () =>
    Effect.gen(function* () {
      const f = fixture([{ ...post("hidden"), appStreamId: "stream" }]);
      yield* f.run;

      expect(f.groupBy).not.toHaveBeenCalled();
      expect(f.cards).not.toHaveBeenCalled();
      expect(f.members).not.toHaveBeenCalled();
      expect(f.anchors).not.toHaveBeenCalled();
    }),
  );

  it.effect("propagates failed card writes without advancing stream heads", () =>
    Effect.gen(function* () {
      const f = fixture([post("failed")]);
      f.cards.mockRejectedValueOnce(new Error("database unavailable"));
      const result = yield* Effect.exit(f.run);

      expect(result._tag).toBe("Failure");
      expect(f.members).not.toHaveBeenCalled();
      expect(f.anchors).not.toHaveBeenCalled();
      expect(f.execute).not.toHaveBeenCalled();
    }),
  );
});
