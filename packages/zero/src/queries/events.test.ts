import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_LAUNCH_RETRO_POST_ID,
  ALL_HANDS_MENTION_VISUAL_COMMENT_ID,
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_ONLY_MENTION_VISUAL_POST_ID,
  FABIA_TEAM_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { deterministicUlid, sortPathDepth } from "@reintersect/database/ulid";
import { asQueryInternals } from "@reintersect/database/zero/internals";
import { Effect } from "effect";
import { createAllDbsLayer, queryJoins, runZQL } from "#__test__/index";
import { eventQueries } from "#queries/events";

const brunoCtx = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

const queryConversation = (ctx: typeof brunoCtx, limit: number) =>
  runZQL(
    eventQueries.conversationEvents.fn({
      args: {
        postId: ALL_HANDS_DISCUSSION_POST_ID,
        teamId: ALL_HANDS_TEAM_ID,
        limit,
        dir: "forward",
        start: null,
      },
      ctx,
    }),
  );

describe("events.conversationEvents", () => {
  it.effect(
    "includes resolution history in pages, cursors and individual event reads",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const id = deterministicUlid(Date.UTC(2031, 0, 1), "resolved-history");
        const postId = ALL_HANDS_DISCUSSION_POST_ID;
        const teamId = ALL_HANDS_TEAM_ID;

        yield* db.teamMessageBoardPostDecisionRun.create({
          data: { id: "historical-run", postId, status: "published" },
        });
        yield* db.teamMessageBoardPostDecision.create({
          data: {
            id: "historical-decision",
            postId,
            sourceRunId: "historical-run",
            titleText: "The original decision",
            document: { type: "doc", content: [] },
            summaryText: "Historical decision",
          },
        });
        yield* db.teamMessageBoardPostEvent.create({
          data: {
            id,
            rootPostId: postId,
            kind: "postResolved",
            sortPath: id,
            decisionId: "historical-decision",
          },
        });

        const updateId = deterministicUlid(Date.UTC(2031, 0, 2), "updated-history");
        yield* db.teamMessageBoardPostEvent.create({
          data: {
            id: updateId,
            rootPostId: postId,
            kind: "postDecisionUpdated",
            sortPath: updateId,
          },
        });
        const args = { postId, teamId, limit: 10, dir: "backward" as const, start: null };
        const page = yield* runZQL(eventQueries.conversationEvents.fn({ args, ctx: brunoCtx }));
        const cursors = yield* runZQL(
          eventQueries.conversationEventCursors.fn({ args, ctx: brunoCtx }),
        );
        const single = yield* runZQL(
          eventQueries.conversationEventById.fn({ args: { postId, teamId, id }, ctx: brunoCtx }),
        );
        const inaccessible = yield* runZQL(
          eventQueries.conversationEvents.fn({
            args,
            ctx: { memberId: "outsider", userId: "outsider", orgId: SANDBOX_ORG_ID },
          }),
        );

        const update = yield* runZQL(
          eventQueries.conversationEventByRowKey.fn({
            args: { postId, teamId, rowKey: updateId },
            ctx: brunoCtx,
          }),
        );
        expect(update).toMatchObject({ id: updateId, kind: "postDecisionUpdated" });
        expect(page.map((event) => event.id)).toContain(updateId);
        expect(cursors.map((event) => event.id)).toContain(updateId);
        expect(page.map((event) => event.id)).toContain(id);
        expect(cursors.map((event) => event.id)).toContain(id);
        expect(single).toMatchObject({
          kind: "postResolved",
          decisionId: "historical-decision",
          actorMemberId: null,
        });
        expect(inaccessible).toEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "relates only newer post activity from other circle members",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const baselineId = deterministicUlid(Date.UTC(2030, 0, 1), "baseline");
        const otherActivityId = deterministicUlid(Date.UTC(2030, 0, 2), "other");
        const selfActivityId = deterministicUlid(Date.UTC(2030, 0, 3), "self");

        yield* db.teamMessageBoardActivity.createMany({
          data: [
            {
              id: otherActivityId,
              createdAt: new Date("2030-01-02T00:00:00.000Z"),
              teamId: ALL_HANDS_TEAM_ID,
              postId: ALL_HANDS_DISCUSSION_POST_ID,
              actorId: FABIA_MEMBER_ID,
            },
            {
              id: selfActivityId,
              createdAt: new Date("2030-01-03T00:00:00.000Z"),
              teamId: ALL_HANDS_TEAM_ID,
              postId: ALL_HANDS_DISCUSSION_POST_ID,
              actorId: BRUNO_MEMBER_ID,
            },
          ],
        });

        const feed = yield* runZQL(
          eventQueries.circleFeed.fn({
            args: {
              teamId: ALL_HANDS_TEAM_ID,
              sort: "activity",
              afterActivityId: baselineId,
              limit: 50,
              dir: "backward",
              start: null,
            },
            ctx: brunoCtx,
          }),
        );
        const discussion = feed.find(({ postId }) => postId === ALL_HANDS_DISCUSSION_POST_ID);

        expect(discussion?.post?.activity.map(({ id }) => id)).toEqual([otherActivityId]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "returns a DFS-ordered flat list where children directly follow their parent",
    () =>
      Effect.gen(function* () {
        const events = yield* queryConversation(brunoCtx, 500);

        expect(events.length).toBeGreaterThan(100);
        expect(events.every(({ rootPostId }) => rootPostId === ALL_HANDS_DISCUSSION_POST_ID)).toBe(
          true,
        );

        const sortPaths = events.map(({ sortPath }) => sortPath);
        expect([...sortPaths].sort()).toEqual(sortPaths);

        for (const [index, event] of events.entries()) {
          expect(event.reply).not.toBeNull();

          if (event.parentId !== null) {
            expect(sortPathDepth(event.sortPath)).toBeGreaterThanOrEqual(1);
            const parentIndex = events.findIndex(({ id }) => id === event.parentId);
            expect(parentIndex).toBeGreaterThanOrEqual(0);
            expect(parentIndex).toBeLessThan(index);
            const parentPath = events[parentIndex]?.sortPath ?? "";
            const between = events.slice(parentIndex + 1, index);
            expect(between.every(({ sortPath }) => sortPath.startsWith(parentPath))).toBe(true);
          }
        }
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "a truncated page never contains a child without its parent",
    () =>
      Effect.gen(function* () {
        const page = yield* queryConversation(brunoCtx, 25);

        expect(page).toHaveLength(25);
        const ids = new Set(page.map(({ id }) => id));
        for (const event of page) {
          if (event.parentId !== null) {
            expect(ids.has(event.parentId)).toBe(true);
          }
        }
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "denies access to conversations outside the requester's circles",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* db.teamMember.deleteMany({
          where: { member: { id: FABIA_MEMBER_ID } },
        });

        const events = yield* queryConversation(
          { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID },
          10,
        );

        expect(events).toHaveLength(0);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "circleFeed supports stable created and activity ordering",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const allHands = yield* db.team.findFirstOrThrow({
          where: { slug: "all-hands" },
          select: { id: true },
        });
        const brunoOnly = yield* db.team.findFirstOrThrow({
          where: { slug: "bruno-only" },
          select: { id: true },
        });

        const createdFeed = yield* runZQL(
          eventQueries.circleFeed.fn({
            args: { teamId: allHands.id, sort: "created", limit: 50, dir: "backward", start: null },
            ctx: brunoCtx,
          }),
        );

        const postCount = yield* db.teamMessageBoardPost.count({
          where: { team: { slug: "all-hands" } },
        });
        expect(createdFeed.length).toBe(Math.min(postCount, 50));
        expect(createdFeed.every(({ post }) => post != null)).toBe(true);

        const sortPaths = createdFeed.map(({ sortPath }) => sortPath);
        expect([...sortPaths].sort().reverse()).toEqual(sortPaths);

        const oldestCreatedEvent = createdFeed.at(-1);
        expect(oldestCreatedEvent).toBeDefined();
        if (oldestCreatedEvent === undefined) return;

        const futureActivityId = deterministicUlid(Date.UTC(2030, 0, 1), oldestCreatedEvent.id);
        yield* db.teamMessageBoardEvent.update({
          where: { id: oldestCreatedEvent.id },
          data: { activitySortPath: futureActivityId },
        });
        const activityFeed = yield* runZQL(
          eventQueries.circleFeed.fn({
            args: {
              teamId: allHands.id,
              sort: "activity",
              limit: 50,
              dir: "backward",
              start: null,
            },
            ctx: brunoCtx,
          }),
        );

        expect(activityFeed[0]?.id).toBe(oldestCreatedEvent.id);
        const activitySortPaths = activityFeed.map(({ activitySortPath }) => activitySortPath);
        expect([...activitySortPaths].sort().reverse()).toEqual(activitySortPaths);

        const [activityHead] = activityFeed;
        expect(activityHead).toBeDefined();
        if (activityHead === undefined) return;

        const nextActivityPage = yield* runZQL(
          eventQueries.circleFeed.fn({
            args: {
              teamId: allHands.id,
              sort: "activity",
              limit: 1,
              dir: "backward",
              start: {
                id: activityHead.id,
                activitySortPath: activityHead.activitySortPath ?? undefined,
              },
            },
            ctx: brunoCtx,
          }),
        );
        expect(nextActivityPage[0]?.id).not.toBe(activityHead.id);

        const createdFeedAfterActivity = yield* runZQL(
          eventQueries.circleFeed.fn({
            args: { teamId: allHands.id, sort: "created", limit: 50, dir: "backward", start: null },
            ctx: brunoCtx,
          }),
        );
        expect(createdFeedAfterActivity.map(({ id }) => id)).toEqual(
          createdFeed.map(({ id }) => id),
        );

        const denied = yield* runZQL(
          eventQueries.circleFeed.fn({
            args: {
              teamId: brunoOnly.id,
              sort: "activity",
              limit: 50,
              dir: "backward",
              start: null,
            },
            ctx: { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID },
          }),
        );
        expect(denied).toHaveLength(0);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "conversationEventById resolves a single event with its reply",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const someEvent = yield* db.teamMessageBoardPostEvent.findFirstOrThrow({
          where: { rootPostId: ALL_HANDS_DISCUSSION_POST_ID },
          select: { id: true, replyId: true },
        });

        const args = {
          postId: ALL_HANDS_DISCUSSION_POST_ID,
          teamId: ALL_HANDS_TEAM_ID,
          id: someEvent.id,
        };

        const event = yield* runZQL(eventQueries.conversationEventById.fn({ args, ctx: brunoCtx }));

        expect(event?.id).toBe(someEvent.id);
        expect(event?.reply?.id).toBe(someEvent.replyId);

        yield* db.teamMember.deleteMany({ where: { member: { id: FABIA_MEMBER_ID } } });

        const denied = yield* runZQL(
          eventQueries.conversationEventById.fn({
            args,
            ctx: { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID },
          }),
        );

        expect(denied).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "conversationEventByRowKey resolves reply and nonreply event keys with access control",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const postId = ALL_HANDS_DISCUSSION_POST_ID;
        const teamId = ALL_HANDS_TEAM_ID;
        const resolutionId = deterministicUlid(Date.UTC(2031, 0, 2), "row-key-resolution");
        const replyEvent = yield* db.teamMessageBoardPostEvent.findFirstOrThrow({
          where: { rootPostId: postId, kind: "reply", replyId: { not: null } },
          select: { id: true, replyId: true },
        });
        expect(replyEvent.replyId).toEqual(expect.any(String));
        if (replyEvent.replyId === null) {
          return yield* Effect.die("Seeded reply event must have a reply id");
        }

        yield* db.teamMessageBoardPostEvent.create({
          data: {
            id: resolutionId,
            rootPostId: postId,
            kind: "postResolved",
            sortPath: resolutionId,
          },
        });

        const resolve = (rowKey: string, ctx = brunoCtx) =>
          runZQL(
            eventQueries.conversationEventByRowKey.fn({
              args: { postId, teamId, rowKey },
              ctx,
            }),
          );

        const resolved = yield* resolve(resolutionId);
        const reply = yield* resolve(replyEvent.replyId);
        const wrongPost = yield* runZQL(
          eventQueries.conversationEventByRowKey.fn({
            args: { postId: ALL_HANDS_LAUNCH_RETRO_POST_ID, teamId, rowKey: resolutionId },
            ctx: brunoCtx,
          }),
        );
        const wrongTeam = yield* runZQL(
          eventQueries.conversationEventByRowKey.fn({
            args: { postId, teamId: FABIA_TEAM_ID, rowKey: resolutionId },
            ctx: brunoCtx,
          }),
        );

        expect(resolved).toMatchObject({ id: resolutionId, kind: "postResolved" });
        expect(reply).toMatchObject({
          id: replyEvent.id,
          replyId: replyEvent.replyId,
          kind: "reply",
        });
        expect(wrongPost).toBeUndefined();
        expect(wrongTeam).toBeUndefined();

        yield* db.teamMember.deleteMany({ where: { member: { id: FABIA_MEMBER_ID } } });

        const denied = yield* resolve(resolutionId, {
          memberId: FABIA_MEMBER_ID,
          orgId: REINTERSECT_ORG_ID,
          userId: FABIA_USER_ID,
        });
        const deniedReply = yield* resolve(replyEvent.replyId, {
          memberId: FABIA_MEMBER_ID,
          orgId: REINTERSECT_ORG_ID,
          userId: FABIA_USER_ID,
        });

        expect(denied).toBeUndefined();
        expect(deniedReply).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "returns mention events only when the viewer can access the source post",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const visibleId = deterministicUlid(Date.UTC(2030, 0, 4), "mention-visible");
        const hiddenId = deterministicUlid(Date.UTC(2030, 0, 5), "mention-hidden");

        yield* db.teamMessageBoardPostEvent.createMany({
          data: [
            {
              id: visibleId,
              kind: "postMentioned",
              rootPostId: ALL_HANDS_DISCUSSION_POST_ID,
              sortPath: visibleId,
              sourcePostId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
              sourceCommentId: ALL_HANDS_MENTION_VISUAL_COMMENT_ID,
              actorMemberId: FABIA_MEMBER_ID,
            },
            {
              id: hiddenId,
              kind: "postMentioned",
              rootPostId: ALL_HANDS_DISCUSSION_POST_ID,
              sortPath: hiddenId,
              sourcePostId: FABIA_ONLY_MENTION_VISUAL_POST_ID,
              actorMemberId: FABIA_MEMBER_ID,
            },
          ],
        });

        const brunoEvents = yield* queryConversation(brunoCtx, 500);
        const brunoVisible = brunoEvents.find(({ id }) => id === visibleId);
        const brunoReplies = brunoEvents.filter(({ kind }) => kind === "reply");

        expect(brunoVisible?.sourcePost?.id).toBe(ALL_HANDS_LAUNCH_RETRO_POST_ID);
        expect(brunoVisible?.sourcePost?.team?.id).toBe(ALL_HANDS_TEAM_ID);
        expect(brunoVisible?.sourceComment?.id).toBe(ALL_HANDS_MENTION_VISUAL_COMMENT_ID);
        expect(brunoVisible?.sourceComment?.author?.member?.user?.id).toBeDefined();
        expect(brunoVisible?.actorMember?.id).toBe(FABIA_MEMBER_ID);
        expect(brunoEvents.find(({ id }) => id === hiddenId)).toBeUndefined();
        expect(brunoReplies.length).toBeGreaterThan(0);

        const fabiaCtx = {
          memberId: FABIA_MEMBER_ID,
          orgId: REINTERSECT_ORG_ID,
          userId: FABIA_USER_ID,
        };
        const fabiaEvents = yield* queryConversation(fabiaCtx, 500);

        expect(fabiaEvents.find(({ id }) => id === hiddenId)?.sourcePost?.id).toBe(
          FABIA_ONLY_MENTION_VISUAL_POST_ID,
        );

        const deniedById = yield* runZQL(
          eventQueries.conversationEventById.fn({
            args: {
              postId: ALL_HANDS_DISCUSSION_POST_ID,
              teamId: ALL_HANDS_TEAM_ID,
              id: hiddenId,
            },
            ctx: brunoCtx,
          }),
        );
        const deniedByRowKey = yield* runZQL(
          eventQueries.conversationEventByRowKey.fn({
            args: {
              postId: ALL_HANDS_DISCUSSION_POST_ID,
              teamId: ALL_HANDS_TEAM_ID,
              rowKey: hiddenId,
            },
            ctx: brunoCtx,
          }),
        );

        expect(deniedById).toBeUndefined();
        expect(deniedByRowKey).toBeUndefined();

        const sourcePost = yield* db.teamMessageBoardPost.findUniqueOrThrow({
          where: { id: FABIA_ONLY_MENTION_VISUAL_POST_ID },
          select: { teamId: true },
        });

        expect(sourcePost.teamId).not.toBe(ALL_HANDS_TEAM_ID);

        yield* db.teamMember.updateMany({
          where: { teamId: sourcePost.teamId, memberId: FABIA_MEMBER_ID },
          data: { disabled: true },
        });

        const afterRevocation = yield* queryConversation(fabiaCtx, 500);

        expect(afterRevocation.find(({ id }) => id === hiddenId)).toBeUndefined();
        expect(afterRevocation.find(({ id }) => id === visibleId)).toBeDefined();
        expect(afterRevocation.filter(({ kind }) => kind === "reply")).toEqual(
          fabiaEvents.filter(({ kind }) => kind === "reply"),
        );

        const mentionPageArgs = {
          postId: ALL_HANDS_DISCUSSION_POST_ID,
          teamId: ALL_HANDS_TEAM_ID,
          dir: "forward" as const,
          limit: 1,
          start: { id: visibleId, sortPath: visibleId },
        };
        const afterMention = yield* runZQL(
          eventQueries.conversationEvents.fn({ args: mentionPageArgs, ctx: fabiaCtx }),
        );
        const afterMentionCursors = yield* runZQL(
          eventQueries.conversationEventCursors.fn({ args: mentionPageArgs, ctx: fabiaCtx }),
        );
        const revokedById = yield* runZQL(
          eventQueries.conversationEventById.fn({
            args: {
              postId: ALL_HANDS_DISCUSSION_POST_ID,
              teamId: ALL_HANDS_TEAM_ID,
              id: hiddenId,
            },
            ctx: fabiaCtx,
          }),
        );
        const revokedByRowKey = yield* runZQL(
          eventQueries.conversationEventByRowKey.fn({
            args: {
              postId: ALL_HANDS_DISCUSSION_POST_ID,
              teamId: ALL_HANDS_TEAM_ID,
              rowKey: hiddenId,
            },
            ctx: fabiaCtx,
          }),
        );

        expect(afterMention).toEqual([]);
        expect(afterMentionCursors).toEqual([]);
        expect(revokedById).toBeUndefined();
        expect(revokedByRowKey).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("events.threadReplyTail", () => {
  it.effect(
    "returns the authorized thread tail, excludes deleted subreplies, and falls back to the root",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const postId = ALL_HANDS_DISCUSSION_POST_ID;
        const teamId = ALL_HANDS_TEAM_ID;
        const root = yield* db.teamMessageBoardPostComment.findFirstOrThrow({
          where: { postId, repliesToId: null, replies: { some: {} } },
          orderBy: { createdAt: "asc" },
          select: { id: true },
        });
        const rootEvent = yield* db.teamMessageBoardPostEvent.findUniqueOrThrow({
          where: { replyId: root.id },
          select: { id: true, sortPath: true, replyId: true },
        });
        const latestChild = yield* db.teamMessageBoardPostEvent.findFirstOrThrow({
          where: { parentId: rootEvent.id, kind: "reply" },
          orderBy: { sortPath: "desc" },
          select: { id: true, sortPath: true, replyId: true },
        });
        const query = (ctx: typeof brunoCtx, requestedTeamId = teamId) =>
          runZQL(
            eventQueries.threadReplyTail.fn({
              args: { postId, teamId: requestedTeamId, rootReplyId: root.id },
              ctx,
            }),
          );

        expect(yield* query(brunoCtx)).toMatchObject(latestChild);

        yield* db.teamMessageBoardPostComment.deleteMany({ where: { repliesToId: root.id } });

        expect(yield* query(brunoCtx)).toMatchObject(rootEvent);

        const sandboxMember = yield* db.member.findFirstOrThrow({
          where: { organizationId: SANDBOX_ORG_ID, userId: BRUNO_USER_ID },
          select: { id: true },
        });
        expect(
          yield* query({
            memberId: sandboxMember.id,
            orgId: SANDBOX_ORG_ID,
            userId: BRUNO_USER_ID,
          }),
        ).toBeUndefined();
        expect(yield* query(brunoCtx, FABIA_TEAM_ID)).toBeUndefined();

        yield* db.teamMessageBoardPostComment.delete({ where: { id: root.id } });

        expect(yield* query(brunoCtx)).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("events.replyReferences", () => {
  it("checks replies from the narrowed post events and requests only compact references", () => {
    const query = eventQueries.replyReferences.fn({
      args: { postId: ALL_HANDS_DISCUSSION_POST_ID, teamId: ALL_HANDS_TEAM_ID },
      ctx: brunoCtx,
    });
    const { ast } = asQueryInternals(query);

    expect(ast.related?.map(({ subquery }) => subquery.alias)).toEqual(["parent"]);
    expect(queryJoins(query)).toContainEqual({
      path: "teamMessageBoardPostEvent>reply",
      op: "EXISTS",
      flip: false,
      scalar: undefined,
      pins: [],
    });
  });

  it.effect(
    "returns ordered non-self reply references and excludes mentions",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const mentionId = deterministicUlid(Date.UTC(2030, 0, 6), "reference-mention");

        yield* db.teamMessageBoardPostEvent.create({
          data: {
            id: mentionId,
            kind: "postMentioned",
            rootPostId: ALL_HANDS_DISCUSSION_POST_ID,
            sortPath: mentionId,
            sourcePostId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
            actorMemberId: FABIA_MEMBER_ID,
          },
        });

        const expected = yield* db.teamMessageBoardPostEvent.findMany({
          where: {
            rootPostId: ALL_HANDS_DISCUSSION_POST_ID,
            kind: "reply",
            reply: { authorId: { not: BRUNO_MEMBER_ID } },
          },
          select: { id: true, replyId: true, parentId: true, sortPath: true },
          orderBy: { sortPath: "asc" },
        });
        const references = yield* runZQL(
          eventQueries.replyReferences.fn({
            args: { postId: ALL_HANDS_DISCUSSION_POST_ID, teamId: ALL_HANDS_TEAM_ID },
            ctx: brunoCtx,
          }),
        );

        expect(references.map(({ id }) => id)).toEqual(expected.map(({ id }) => id));
        expect(references.map(({ sortPath }) => sortPath)).toEqual(
          expected.map(({ sortPath }) => sortPath),
        );
        expect(references.every(({ kind }) => kind === "reply")).toBe(true);
        expect(references.every((reference) => !("reply" in reference))).toBe(true);
        expect(references.some(({ id }) => id === mentionId)).toBe(false);

        const ownReply = yield* db.teamMessageBoardPostEvent.findFirstOrThrow({
          where: {
            rootPostId: ALL_HANDS_DISCUSSION_POST_ID,
            kind: "reply",
            reply: { authorId: BRUNO_MEMBER_ID },
          },
          select: { id: true },
        });
        expect(references.some(({ id }) => id === ownReply.id)).toBe(false);

        const child = references.find(({ parentId }) => parentId !== null);
        expect(child).toBeDefined();
        if (child === undefined) return;
        expect(child.parent?.id).toBe(child.parentId);
        expect(child.parent).not.toHaveProperty("reply");
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "denies references for the wrong member, workspace, team, post, and disabled membership",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const sandboxMember = yield* db.member.findFirstOrThrow({
          where: { organizationId: SANDBOX_ORG_ID, userId: BRUNO_USER_ID },
          select: { id: true },
        });

        const query = (
          ctx: typeof brunoCtx,
          postId = ALL_HANDS_DISCUSSION_POST_ID,
          teamId = ALL_HANDS_TEAM_ID,
        ) => runZQL(eventQueries.replyReferences.fn({ args: { postId, teamId }, ctx }));

        expect(
          yield* query({
            memberId: sandboxMember.id,
            orgId: SANDBOX_ORG_ID,
            userId: BRUNO_USER_ID,
          }),
        ).toEqual([]);
        expect(yield* query(brunoCtx, ALL_HANDS_DISCUSSION_POST_ID, FABIA_TEAM_ID)).toEqual([]);
        expect(yield* query(brunoCtx, FABIA_ONLY_MENTION_VISUAL_POST_ID)).toEqual([]);

        yield* db.teamMember.update({
          where: {
            teamId_memberId: { teamId: ALL_HANDS_TEAM_ID, memberId: BRUNO_MEMBER_ID },
          },
          data: { disabled: true },
        });
        expect(yield* query(brunoCtx)).toEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("events.parentReplyNeighbor", () => {
  it("requests a compact event without related rows", () => {
    const query = eventQueries.parentReplyNeighbor.fn({
      args: {
        postId: ALL_HANDS_DISCUSSION_POST_ID,
        teamId: ALL_HANDS_TEAM_ID,
        sortPath: "01ARZ3NDEKTSV4RRFFQ69G5FAV",
        direction: "next",
      },
      ctx: brunoCtx,
    });
    const { ast } = asQueryInternals(query);

    expect(ast.related ?? []).toEqual([]);
  });

  it.effect(
    "returns adjacent root replies in either direction, including own replies",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const roots = yield* db.teamMessageBoardPostEvent.findMany({
          where: {
            rootPostId: ALL_HANDS_DISCUSSION_POST_ID,
            kind: "reply",
            parentId: null,
            replyId: { not: null },
          },
          select: {
            id: true,
            sortPath: true,
            parentId: true,
            reply: { select: { authorId: true } },
          },
          orderBy: { sortPath: "asc" },
        });
        const ownIndex = roots.findIndex(({ reply }) => reply?.authorId === BRUNO_MEMBER_ID);
        expect(ownIndex).toBeGreaterThan(0);
        expect(ownIndex).toBeLessThan(roots.length - 1);
        const own = roots[ownIndex];
        const previous = roots[ownIndex - 1];
        const next = roots[ownIndex + 1];
        if (own === undefined || previous === undefined || next === undefined) return;

        const mentionId = deterministicUlid(Date.UTC(2030, 0, 7), "neighbor-mention");
        yield* db.teamMessageBoardPostEvent.create({
          data: {
            id: mentionId,
            kind: "postMentioned",
            rootPostId: ALL_HANDS_DISCUSSION_POST_ID,
            sortPath: `${previous.sortPath}Z`,
            sourcePostId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
            actorMemberId: FABIA_MEMBER_ID,
          },
        });

        const query = (direction: "previous" | "next", anchor: string) =>
          runZQL(
            eventQueries.parentReplyNeighbor.fn({
              args: {
                postId: ALL_HANDS_DISCUSSION_POST_ID,
                teamId: ALL_HANDS_TEAM_ID,
                sortPath: anchor,
                direction,
              },
              ctx: brunoCtx,
            }),
          );
        const previousNeighbor = yield* query("previous", own.sortPath);
        const nextNeighbor = yield* query("next", own.sortPath);
        const ownFromPrevious = yield* query("next", previous.sortPath);
        const ownFromNext = yield* query("previous", next.sortPath);

        expect(previousNeighbor?.id).toBe(previous.id);
        expect(nextNeighbor?.id).toBe(next.id);
        expect(ownFromPrevious?.id).toBe(own.id);
        expect(ownFromNext?.id).toBe(own.id);
        expect(ownFromPrevious?.parentId).toBeNull();
        expect(ownFromPrevious).not.toHaveProperty("reply");
        expect(ownFromPrevious?.id).not.toBe(mentionId);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "denies neighbors for inaccessible post and team contexts",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const root = yield* db.teamMessageBoardPostEvent.findFirstOrThrow({
          where: {
            rootPostId: ALL_HANDS_DISCUSSION_POST_ID,
            kind: "reply",
            parentId: null,
            replyId: { not: null },
          },
          select: { sortPath: true },
        });
        const query = (postId: string, teamId: string, ctx: typeof brunoCtx) =>
          runZQL(
            eventQueries.parentReplyNeighbor.fn({
              args: { postId, teamId, sortPath: root.sortPath, direction: "next" },
              ctx,
            }),
          );
        const sandboxMember = yield* db.member.findFirstOrThrow({
          where: { organizationId: SANDBOX_ORG_ID, userId: BRUNO_USER_ID },
          select: { id: true },
        });

        expect(yield* query(ALL_HANDS_DISCUSSION_POST_ID, FABIA_TEAM_ID, brunoCtx)).toBeUndefined();
        expect(
          yield* query(ALL_HANDS_DISCUSSION_POST_ID, ALL_HANDS_TEAM_ID, {
            memberId: sandboxMember.id,
            orgId: SANDBOX_ORG_ID,
            userId: BRUNO_USER_ID,
          }),
        ).toBeUndefined();
        expect(
          yield* query(FABIA_ONLY_MENTION_VISUAL_POST_ID, ALL_HANDS_TEAM_ID, brunoCtx),
        ).toBeUndefined();

        yield* db.teamMember.update({
          where: {
            teamId_memberId: { teamId: ALL_HANDS_TEAM_ID, memberId: BRUNO_MEMBER_ID },
          },
          data: { disabled: true },
        });
        expect(
          yield* query(ALL_HANDS_DISCUSSION_POST_ID, ALL_HANDS_TEAM_ID, brunoCtx),
        ).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("events read watermarks", () => {
  it.effect(
    "returns only the current member's authorized post and thread watermarks",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const [brunoTeamMember, fabiaTeamMember] = yield* Effect.all([
          db.teamMember.findUniqueOrThrow({
            where: {
              teamId_memberId: { teamId: ALL_HANDS_TEAM_ID, memberId: BRUNO_MEMBER_ID },
            },
          }),
          db.teamMember.findUniqueOrThrow({
            where: {
              teamId_memberId: { teamId: ALL_HANDS_TEAM_ID, memberId: FABIA_MEMBER_ID },
            },
          }),
        ]);
        const roots = yield* db.teamMessageBoardPostComment.findMany({
          where: { postId: ALL_HANDS_DISCUSSION_POST_ID, repliesToId: null },
          select: { id: true },
          orderBy: { id: "asc" },
          take: 2,
        });
        const [firstRoot, secondRoot] = roots;
        expect(firstRoot).toBeDefined();
        expect(secondRoot).toBeDefined();
        if (firstRoot === undefined || secondRoot === undefined) return;

        yield* db.teamMessageBoardPostSubscriber.create({
          data: {
            id: "read-watermark-post-bruno",
            postId: ALL_HANDS_DISCUSSION_POST_ID,
            teamMemberId: brunoTeamMember.id,
            lastSeenReplyId: firstRoot.id,
            lastSeenReplyTime: new Date("2030-01-01T00:00:00.000Z"),
          },
        });
        yield* db.teamMessageBoardPostSubscriber.create({
          data: {
            id: "read-watermark-post-fabia",
            postId: ALL_HANDS_DISCUSSION_POST_ID,
            teamMemberId: fabiaTeamMember.id,
            lastSeenReplyId: secondRoot.id,
            lastSeenReplyTime: new Date("2030-01-02T00:00:00.000Z"),
          },
        });
        yield* db.teamMessageBoardPostCommentThreadSubscriber.createMany({
          data: [
            {
              id: "read-watermark-thread-bruno-a",
              commentId: firstRoot.id,
              teamMemberId: brunoTeamMember.id,
              lastSeenSubreplyId: firstRoot.id,
              lastSeenSubreplyTime: new Date("2030-01-01T00:00:00.000Z"),
            },
            {
              id: "read-watermark-thread-bruno-b",
              commentId: secondRoot.id,
              teamMemberId: brunoTeamMember.id,
            },
            {
              id: "read-watermark-thread-fabia",
              commentId: firstRoot.id,
              teamMemberId: fabiaTeamMember.id,
            },
          ],
        });

        const post = yield* runZQL(
          eventQueries.postReadWatermark.fn({
            args: { postId: ALL_HANDS_DISCUSSION_POST_ID, teamId: ALL_HANDS_TEAM_ID },
            ctx: brunoCtx,
          }),
        );
        const threads = yield* runZQL(
          eventQueries.threadReadWatermarks.fn({
            args: { postId: ALL_HANDS_DISCUSSION_POST_ID, teamId: ALL_HANDS_TEAM_ID },
            ctx: brunoCtx,
          }),
        );

        expect(post).toMatchObject({
          id: "read-watermark-post-bruno",
          postId: ALL_HANDS_DISCUSSION_POST_ID,
          teamMemberId: brunoTeamMember.id,
          lastSeenReplyId: firstRoot.id,
        });
        expect(threads.map(({ id }) => id)).toEqual([
          "read-watermark-thread-bruno-a",
          "read-watermark-thread-bruno-b",
        ]);
        expect(threads.every(({ teamMemberId }) => teamMemberId === brunoTeamMember.id)).toBe(true);

        const sandboxMember = yield* db.member.findFirstOrThrow({
          where: { organizationId: SANDBOX_ORG_ID, userId: BRUNO_USER_ID },
          select: { id: true },
        });
        const wrongWorkspace = {
          memberId: sandboxMember.id,
          orgId: SANDBOX_ORG_ID,
          userId: BRUNO_USER_ID,
        };
        const wrongMember = yield* runZQL(
          eventQueries.postReadWatermark.fn({
            args: { postId: ALL_HANDS_DISCUSSION_POST_ID, teamId: ALL_HANDS_TEAM_ID },
            ctx: { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID },
          }),
        );
        const wrongTeam = yield* runZQL(
          eventQueries.postReadWatermark.fn({
            args: { postId: ALL_HANDS_DISCUSSION_POST_ID, teamId: FABIA_TEAM_ID },
            ctx: brunoCtx,
          }),
        );
        const wrongPost = yield* runZQL(
          eventQueries.postReadWatermark.fn({
            args: { postId: FABIA_ONLY_MENTION_VISUAL_POST_ID, teamId: ALL_HANDS_TEAM_ID },
            ctx: brunoCtx,
          }),
        );
        const foreignPost = yield* runZQL(
          eventQueries.postReadWatermark.fn({
            args: { postId: ALL_HANDS_DISCUSSION_POST_ID, teamId: ALL_HANDS_TEAM_ID },
            ctx: wrongWorkspace,
          }),
        );
        expect(wrongMember?.id).toBe("read-watermark-post-fabia");
        expect(wrongMember?.id).not.toBe(post?.id);
        expect(wrongTeam).toBeUndefined();
        expect(wrongPost).toBeUndefined();
        expect(foreignPost).toBeUndefined();

        yield* Effect.forEach(
          [
            {
              args: { postId: ALL_HANDS_DISCUSSION_POST_ID, teamId: FABIA_TEAM_ID },
              ctx: brunoCtx,
            },
            {
              args: { postId: FABIA_ONLY_MENTION_VISUAL_POST_ID, teamId: ALL_HANDS_TEAM_ID },
              ctx: brunoCtx,
            },
            {
              args: { postId: ALL_HANDS_DISCUSSION_POST_ID, teamId: ALL_HANDS_TEAM_ID },
              ctx: wrongWorkspace,
            },
            {
              args: { postId: ALL_HANDS_DISCUSSION_POST_ID, teamId: ALL_HANDS_TEAM_ID },
              ctx: { ...brunoCtx, userId: FABIA_USER_ID },
            },
            {
              args: { postId: ALL_HANDS_DISCUSSION_POST_ID, teamId: ALL_HANDS_TEAM_ID },
              ctx: { ...brunoCtx, orgId: SANDBOX_ORG_ID },
            },
          ],
          (input) =>
            Effect.gen(function* () {
              const deniedPost = yield* runZQL(eventQueries.postReadWatermark.fn(input));
              const deniedThreads = yield* runZQL(eventQueries.threadReadWatermarks.fn(input));
              expect(deniedPost).toBeUndefined();
              expect(deniedThreads).toEqual([]);
            }),
        );

        yield* db.member.update({ where: { id: BRUNO_MEMBER_ID }, data: { deactivated: true } });
        const deactivatedInput = {
          args: { postId: ALL_HANDS_DISCUSSION_POST_ID, teamId: ALL_HANDS_TEAM_ID },
          ctx: brunoCtx,
        };
        expect(yield* runZQL(eventQueries.postReadWatermark.fn(deactivatedInput))).toBeUndefined();
        expect(yield* runZQL(eventQueries.threadReadWatermarks.fn(deactivatedInput))).toEqual([]);
        yield* db.member.update({ where: { id: BRUNO_MEMBER_ID }, data: { deactivated: false } });

        yield* db.teamMember.update({
          where: { id: brunoTeamMember.id },
          data: { disabled: true },
        });
        const disabledPost = yield* runZQL(
          eventQueries.postReadWatermark.fn({
            args: { postId: ALL_HANDS_DISCUSSION_POST_ID, teamId: ALL_HANDS_TEAM_ID },
            ctx: brunoCtx,
          }),
        );
        const disabledThreads = yield* runZQL(
          eventQueries.threadReadWatermarks.fn({
            args: { postId: ALL_HANDS_DISCUSSION_POST_ID, teamId: ALL_HANDS_TEAM_ID },
            ctx: brunoCtx,
          }),
        );
        expect(disabledPost).toBeUndefined();
        expect(disabledThreads).toEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});
