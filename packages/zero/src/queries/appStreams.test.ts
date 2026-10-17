import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_MEMBER_TEAM_MEMBER_ID,
  ALL_HANDS_OWNER_TEAM_MEMBER_ID,
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { Effect } from "effect";
import {
  createAllDbsLayer,
  queryRelations,
  runTransaction,
  runZQL,
  seedAppConversation,
  seedAppStream,
  seedAppStreamSubscription,
} from "#__test__/index";
import { appActivityAt } from "#helpers/appStream";
import { postCounts } from "#helpers/turnState";
import { adjustPostCounts } from "#mutations/turnState";
import { appStreamQueries, type MyAppStreamsResult } from "#queries/appStreams";
import { postQueries } from "#queries/posts";

const brunoCtx = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };
const fabiaCtx = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID };

const at = (minute: number) => new Date(Date.UTC(2030, 0, 1, 0, minute));

interface PostCountsSeed {
  readonly commentCount: number;
  readonly appEventCount?: number;
  readonly lastAppEventAt?: Date | null;
}

const setPostCounts = Effect.fn("test.setPostCounts")(function* (
  postId: string,
  counts: PostCountsSeed,
) {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPostCounts.upsert({
    where: { id: postId },
    create: { id: postId, ...counts },
    update: counts,
  });
});

const sandboxBrunoCtx = Effect.gen(function* () {
  const db = yield* PrismaService;

  const member = yield* db.member.findFirstOrThrow({
    where: { organizationId: SANDBOX_ORG_ID, userId: BRUNO_USER_ID },
  });

  return { memberId: member.id, orgId: SANDBOX_ORG_ID, userId: BRUNO_USER_ID };
});

const conversationIds = (
  ctx: typeof brunoCtx,
  args: { teamId: string; excludedStreamIds: ReadonlyArray<string>; appStreamId?: string },
) =>
  runZQL(
    appStreamQueries.conversations.fn({
      args: { ...args, limit: 50, dir: "backward", start: null },
      ctx,
    }),
  ).pipe(Effect.map((rows) => rows.map(({ id }) => id)));

describe("appStreams.forCircle", () => {
  it.effect(
    "returns every stream with only the caller's subscription row (scalar: teamMember pinned by teamId and memberId literals, TeamMember @@unique([teamId, memberId]))",
    () =>
      Effect.gen(function* () {
        const streamId = yield* seedAppStream({ teamId: ALL_HANDS_TEAM_ID });
        const revokedId = yield* seedAppStream({
          teamId: ALL_HANDS_TEAM_ID,
          createdAt: new Date("2030-01-02T00:00:00.000Z"),
          revokedAt: new Date("2030-01-03T00:00:00.000Z"),
        });
        yield* seedAppStream({ teamId: FRENS_TEAM_ID });
        const brunoRowId = yield* seedAppStreamSubscription({
          appStreamId: streamId,
          teamMemberId: ALL_HANDS_OWNER_TEAM_MEMBER_ID,
          subscribed: true,
        });
        const fabiaRowId = yield* seedAppStreamSubscription({
          appStreamId: streamId,
          teamMemberId: ALL_HANDS_MEMBER_TEAM_MEMBER_ID,
          subscribed: false,
        });

        const fabiaStreams = yield* runZQL(
          appStreamQueries.forCircle.fn({ args: { teamId: ALL_HANDS_TEAM_ID }, ctx: fabiaCtx }),
        );
        const brunoStreams = yield* runZQL(
          appStreamQueries.forCircle.fn({ args: { teamId: ALL_HANDS_TEAM_ID }, ctx: brunoCtx }),
        );

        expect(fabiaStreams.map(({ id }) => id)).toEqual([streamId, revokedId]);
        expect(fabiaStreams[0]?.subscriptions).toMatchObject({ id: fabiaRowId, subscribed: false });
        expect(fabiaStreams[1]?.subscriptions ?? null).toBeNull();
        expect(brunoStreams[0]?.subscriptions).toMatchObject({ id: brunoRowId, subscribed: true });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "returns nothing to another workspace or a deactivated member",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const streamId = yield* seedAppStream({ teamId: ALL_HANDS_TEAM_ID });
        const postId = yield* seedAppConversation({
          teamId: ALL_HANDS_TEAM_ID,
          appStreamId: streamId,
          lastAppActivityAt: at(5),
        });
        const outsiderCtx = yield* sandboxBrunoCtx;

        const outsiderQueries = {
          streams: yield* runZQL(
            appStreamQueries.forCircle.fn({
              args: { teamId: ALL_HANDS_TEAM_ID },
              ctx: outsiderCtx,
            }),
          ),
          conversations: yield* conversationIds(outsiderCtx, {
            teamId: ALL_HANDS_TEAM_ID,
            excludedStreamIds: [],
          }),
          conversation: yield* runZQL(
            appStreamQueries.conversationByPostId.fn({
              args: { teamId: ALL_HANDS_TEAM_ID, postId },
              ctx: outsiderCtx,
            }),
          ),
          unseen: yield* runZQL(
            appStreamQueries.unseenConversations.fn({
              args: { teamId: ALL_HANDS_TEAM_ID, after: 0, limit: 100 },
              ctx: outsiderCtx,
            }),
          ),
        };

        expect(outsiderQueries).toEqual({
          streams: [],
          conversations: [],
          conversation: undefined,
          unseen: [],
        });

        yield* db.member.update({ where: { id: FABIA_MEMBER_ID }, data: { deactivated: true } });

        expect(
          yield* runZQL(
            appStreamQueries.forCircle.fn({ args: { teamId: ALL_HANDS_TEAM_ID }, ctx: fabiaCtx }),
          ),
        ).toEqual([]);
        expect(
          yield* conversationIds(fabiaCtx, { teamId: ALL_HANDS_TEAM_ID, excludedStreamIds: [] }),
        ).toEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

const myStreams = (ctx: typeof brunoCtx) =>
  runZQL(appStreamQueries.mine.fn({ args: undefined, ctx }));

const idsOf = (streams: MyAppStreamsResult) => streams.map(({ id }) => id);

describe("appStreams.mine", () => {
  it.effect(
    "returns the live streams of every circle the caller belongs to, each with only the caller's subscription row",
    () =>
      Effect.gen(function* () {
        const allHandsId = yield* seedAppStream({ teamId: ALL_HANDS_TEAM_ID });
        const revokedId = yield* seedAppStream({
          teamId: ALL_HANDS_TEAM_ID,
          revokedAt: new Date("2030-01-03T00:00:00.000Z"),
        });
        const frensId = yield* seedAppStream({ teamId: FRENS_TEAM_ID });
        const brunoRowId = yield* seedAppStreamSubscription({
          appStreamId: allHandsId,
          teamMemberId: ALL_HANDS_OWNER_TEAM_MEMBER_ID,
          subscribed: true,
        });
        const fabiaRowId = yield* seedAppStreamSubscription({
          appStreamId: allHandsId,
          teamMemberId: ALL_HANDS_MEMBER_TEAM_MEMBER_ID,
          subscribed: false,
        });

        const fabiaStreams = yield* myStreams(fabiaCtx);
        const brunoStreams = yield* myStreams(brunoCtx);
        const fabiaAllHands = fabiaStreams.find(({ id }) => id === allHandsId);
        const brunoAllHands = brunoStreams.find(({ id }) => id === allHandsId);
        const brunoFrens = brunoStreams.find(({ id }) => id === frensId);

        expect(idsOf(fabiaStreams)).toContain(allHandsId);
        expect(idsOf(fabiaStreams)).not.toContain(frensId);
        expect(idsOf(fabiaStreams)).not.toContain(revokedId);
        expect(idsOf(brunoStreams)).toEqual(expect.arrayContaining([allHandsId, frensId]));
        expect(idsOf(brunoStreams)).not.toContain(revokedId);
        expect(fabiaAllHands?.teamId).toBe(ALL_HANDS_TEAM_ID);
        expect(fabiaAllHands?.subscriptions).toMatchObject({ id: fabiaRowId, subscribed: false });
        expect(brunoAllHands?.subscriptions).toMatchObject({ id: brunoRowId, subscribed: true });
        expect(brunoFrens?.subscriptions ?? null).toBeNull();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "leaves out circles the caller left, other workspaces and deactivated members",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const streamId = yield* seedAppStream({ teamId: ALL_HANDS_TEAM_ID });
        const outsiderCtx = yield* sandboxBrunoCtx;

        expect(idsOf(yield* myStreams(outsiderCtx))).not.toContain(streamId);

        yield* db.teamMember.update({
          where: { id: ALL_HANDS_MEMBER_TEAM_MEMBER_ID },
          data: { disabled: true },
        });

        expect(idsOf(yield* myStreams(fabiaCtx))).not.toContain(streamId);
        expect(idsOf(yield* myStreams(brunoCtx))).toContain(streamId);

        yield* db.member.update({ where: { id: BRUNO_MEMBER_ID }, data: { deactivated: true } });

        expect(yield* myStreams(brunoCtx)).toEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("appStreams.conversations", () => {
  it.effect(
    "excludes the streams the caller unsubscribed from, as derived from forCircle",
    () =>
      Effect.gen(function* () {
        const unsubscribedId = yield* seedAppStream({ teamId: ALL_HANDS_TEAM_ID });
        const noRowId = yield* seedAppStream({ teamId: ALL_HANDS_TEAM_ID });
        const otherUnsubscribedId = yield* seedAppStream({ teamId: ALL_HANDS_TEAM_ID });
        const unsubscribedPost = yield* seedAppConversation({
          teamId: ALL_HANDS_TEAM_ID,
          appStreamId: unsubscribedId,
          lastAppActivityAt: at(3),
        });
        const noRowPost = yield* seedAppConversation({
          teamId: ALL_HANDS_TEAM_ID,
          appStreamId: noRowId,
          lastAppActivityAt: at(2),
        });
        const otherUnsubscribedPost = yield* seedAppConversation({
          teamId: ALL_HANDS_TEAM_ID,
          appStreamId: otherUnsubscribedId,
          lastAppActivityAt: at(1),
        });
        yield* seedAppStreamSubscription({
          appStreamId: unsubscribedId,
          teamMemberId: ALL_HANDS_MEMBER_TEAM_MEMBER_ID,
          subscribed: false,
        });
        yield* seedAppStreamSubscription({
          appStreamId: unsubscribedId,
          teamMemberId: ALL_HANDS_OWNER_TEAM_MEMBER_ID,
          subscribed: true,
        });
        yield* seedAppStreamSubscription({
          appStreamId: otherUnsubscribedId,
          teamMemberId: ALL_HANDS_OWNER_TEAM_MEMBER_ID,
          subscribed: false,
        });

        const unsubscribedStreamIds = (ctx: typeof brunoCtx) =>
          runZQL(appStreamQueries.forCircle.fn({ args: { teamId: ALL_HANDS_TEAM_ID }, ctx })).pipe(
            Effect.map((streams) =>
              streams
                .filter(({ subscriptions }) => subscriptions?.subscribed === false)
                .map(({ id }) => id),
            ),
          );
        const fabiaExcluded = yield* unsubscribedStreamIds(fabiaCtx);
        const brunoExcluded = yield* unsubscribedStreamIds(brunoCtx);

        expect(fabiaExcluded).toEqual([unsubscribedId]);
        expect(brunoExcluded).toEqual([otherUnsubscribedId]);
        expect(
          yield* conversationIds(fabiaCtx, {
            teamId: ALL_HANDS_TEAM_ID,
            excludedStreamIds: fabiaExcluded,
          }),
        ).toEqual([noRowPost, otherUnsubscribedPost]);
        expect(
          yield* conversationIds(brunoCtx, {
            teamId: ALL_HANDS_TEAM_ID,
            excludedStreamIds: brunoExcluded,
          }),
        ).toEqual([unsubscribedPost, noRowPost]);
        expect(
          yield* conversationIds(fabiaCtx, { teamId: ALL_HANDS_TEAM_ID, excludedStreamIds: [] }),
        ).toEqual([unsubscribedPost, noRowPost, otherUnsubscribedPost]);
        expect(
          yield* conversationIds(fabiaCtx, {
            teamId: ALL_HANDS_TEAM_ID,
            excludedStreamIds: ["unknown-stream"],
          }),
        ).toEqual([unsubscribedPost, noRowPost, otherUnsubscribedPost]);
        expect(
          yield* runZQL(
            appStreamQueries.conversationCursors.fn({
              args: {
                teamId: ALL_HANDS_TEAM_ID,
                excludedStreamIds: fabiaExcluded,
                limit: 50,
                dir: "backward",
                start: null,
              },
              ctx: fabiaCtx,
            }),
          ).pipe(Effect.map((rows) => rows.map(({ id }) => id))),
        ).toEqual([noRowPost, otherUnsubscribedPost]);
        expect(
          yield* conversationIds(fabiaCtx, {
            teamId: ALL_HANDS_TEAM_ID,
            excludedStreamIds: [],
            appStreamId: noRowId,
          }),
        ).toEqual([noRowPost]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "pages across equal activity timestamps without gaps or repeats",
    () =>
      Effect.gen(function* () {
        const streamId = yield* seedAppStream({ teamId: ALL_HANDS_TEAM_ID });
        const newest = yield* seedAppConversation({
          teamId: ALL_HANDS_TEAM_ID,
          appStreamId: streamId,
          lastAppActivityAt: at(9),
        });
        yield* setPostCounts(newest, { commentCount: 3 });
        const tied = yield* Effect.forEach(["tie-a", "tie-b", "tie-c"], (id) =>
          seedAppConversation({
            teamId: ALL_HANDS_TEAM_ID,
            appStreamId: streamId,
            lastAppActivityAt: at(4),
            id,
          }),
        );
        const args = { teamId: ALL_HANDS_TEAM_ID, excludedStreamIds: [], dir: "backward" as const };

        const firstPage = yield* runZQL(
          appStreamQueries.conversations.fn({
            args: { ...args, limit: 2, start: null },
            ctx: brunoCtx,
          }),
        );
        const last = firstPage[firstPage.length - 1];
        const cursor = { id: last?.id, lastAppActivityAt: last?.lastAppActivityAt ?? undefined };
        const secondPage = yield* runZQL(
          appStreamQueries.conversationCursors.fn({
            args: { ...args, limit: 10, start: cursor },
            ctx: brunoCtx,
          }),
        );

        expect(firstPage.map(({ id }) => id)).toEqual([newest, "tie-c"]);
        expect(secondPage.map(({ id }) => id)).toEqual(["tie-b", "tie-a"]);
        expect(tied).toHaveLength(3);
        expect(firstPage[0]).toMatchObject({
          author: { kind: "app", appStream: { id: streamId } },
          appStream: { id: streamId },
        });
        expect(firstPage[0] && postCounts(firstPage[0]).commentCount).toBe(3);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "reads one conversation by post id and ignores member posts",
    () =>
      Effect.gen(function* () {
        const streamId = yield* seedAppStream({ teamId: ALL_HANDS_TEAM_ID });
        const postId = yield* seedAppConversation({
          teamId: ALL_HANDS_TEAM_ID,
          appStreamId: streamId,
          lastAppActivityAt: at(1),
        });
        yield* setPostCounts(postId, { commentCount: 2, appEventCount: 4 });

        const conversation = yield* runZQL(
          appStreamQueries.conversationByPostId.fn({
            args: { teamId: ALL_HANDS_TEAM_ID, postId },
            ctx: fabiaCtx,
          }),
        );
        const memberPost = yield* runZQL(
          appStreamQueries.conversationByPostId.fn({
            args: { teamId: ALL_HANDS_TEAM_ID, postId: "luhvy7bjek4hkhsqgbslzfm0" },
            ctx: fabiaCtx,
          }),
        );

        expect(conversation).toMatchObject({ id: postId, appStreamId: streamId, promotedAt: null });
        expect(conversation && postCounts(conversation)).toMatchObject({
          commentCount: 2,
          appEventCount: 4,
        });
        expect(memberPost).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "carries the reactions with their member users and the decision relations the card reads",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const streamId = yield* seedAppStream({ teamId: ALL_HANDS_TEAM_ID });
        const postId = yield* seedAppConversation({
          teamId: ALL_HANDS_TEAM_ID,
          appStreamId: streamId,
          lastAppActivityAt: at(1),
        });
        const fabiaReaction = yield* db.teamMessageBoardPostReaction.create({
          data: {
            postId,
            emoji: "🎉",
            createdByTeamMemberId: ALL_HANDS_MEMBER_TEAM_MEMBER_ID,
            createdAt: at(2),
          },
        });
        const brunoReaction = yield* db.teamMessageBoardPostReaction.create({
          data: {
            postId,
            emoji: "👀",
            createdByTeamMemberId: ALL_HANDS_OWNER_TEAM_MEMBER_ID,
            createdAt: at(3),
          },
        });

        const byPostId = yield* runZQL(
          appStreamQueries.conversationByPostId.fn({
            args: { teamId: ALL_HANDS_TEAM_ID, postId },
            ctx: fabiaCtx,
          }),
        );
        const [listed] = yield* runZQL(
          appStreamQueries.conversations.fn({
            args: {
              teamId: ALL_HANDS_TEAM_ID,
              appStreamId: streamId,
              excludedStreamIds: [],
              limit: 50,
              dir: "backward",
              start: null,
            },
            ctx: fabiaCtx,
          }),
        );

        for (const conversation of [byPostId, listed]) {
          expect(
            conversation?.reactions.map(({ id, emoji, createdByTeamMember }) => ({
              id,
              emoji,
              userId: createdByTeamMember?.member?.user?.id,
            })),
          ).toEqual([
            { id: fabiaReaction.id, emoji: "🎉", userId: FABIA_USER_ID },
            { id: brunoReaction.id, emoji: "👀", userId: BRUNO_USER_ID },
          ]);
          expect(conversation).toMatchObject({
            currentDecision: null,
            latestDecisionRun: null,
            promotedAt: null,
          });
        }
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

const unseenIn = (appStreamId: string, after: number) =>
  runZQL(
    appStreamQueries.unseenConversations.fn({
      args: { teamId: ALL_HANDS_TEAM_ID, appStreamId, after, limit: 10 },
      ctx: brunoCtx,
    }),
  ).pipe(Effect.map((rows) => rows.map(({ id }) => id)));

const conversationOf = (postId: string) =>
  runZQL(
    appStreamQueries.conversationByPostId.fn({
      args: { teamId: ALL_HANDS_TEAM_ID, postId },
      ctx: brunoCtx,
    }),
  );

const seenThroughOf = (postId: string) =>
  conversationOf(postId).pipe(
    Effect.map((conversation) => (conversation === undefined ? null : appActivityAt(conversation))),
  );

describe("appStreams.unseenConversations", () => {
  it.effect(
    "respects after, stream, limit, and the circle",
    () =>
      Effect.gen(function* () {
        const streamId = yield* seedAppStream({ teamId: ALL_HANDS_TEAM_ID });
        const otherStreamId = yield* seedAppStream({ teamId: ALL_HANDS_TEAM_ID });
        const frensStreamId = yield* seedAppStream({ teamId: FRENS_TEAM_ID });
        yield* seedAppConversation({
          teamId: ALL_HANDS_TEAM_ID,
          appStreamId: streamId,
          lastAppActivityAt: at(1),
        });
        const second = yield* seedAppConversation({
          teamId: ALL_HANDS_TEAM_ID,
          appStreamId: streamId,
          lastAppActivityAt: at(2),
        });
        const third = yield* seedAppConversation({
          teamId: ALL_HANDS_TEAM_ID,
          appStreamId: streamId,
          lastAppActivityAt: at(3),
        });
        const otherStream = yield* seedAppConversation({
          teamId: ALL_HANDS_TEAM_ID,
          appStreamId: otherStreamId,
          lastAppActivityAt: at(4),
        });
        yield* seedAppConversation({
          teamId: FRENS_TEAM_ID,
          appStreamId: frensStreamId,
          lastAppActivityAt: at(5),
        });
        const unseen = (args: { appStreamId?: string; limit: number }) =>
          runZQL(
            appStreamQueries.unseenConversations.fn({
              args: { teamId: ALL_HANDS_TEAM_ID, after: at(1).getTime(), ...args },
              ctx: brunoCtx,
            }),
          ).pipe(Effect.map((rows) => rows.map(({ id }) => id)));

        expect(yield* unseen({ limit: 100 })).toEqual([otherStream, third, second]);
        expect(yield* unseen({ appStreamId: streamId, limit: 100 })).toEqual([third, second]);
        expect(yield* unseen({ limit: 2 })).toEqual([otherStream, third]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "keeps a thread unseen when a second app event lands inside the activity-sort throttle",
    () =>
      Effect.gen(function* () {
        const streamId = yield* seedAppStream({ teamId: ALL_HANDS_TEAM_ID });
        const firstEvent = at(10);
        const secondEvent = new Date(firstEvent.getTime() + 10_000);
        const postId = yield* seedAppConversation({
          teamId: ALL_HANDS_TEAM_ID,
          appStreamId: streamId,
          lastAppActivityAt: firstEvent,
        });

        yield* setPostCounts(postId, { commentCount: 1, lastAppEventAt: firstEvent });
        const seenThrough = yield* seenThroughOf(postId);

        expect(seenThrough).toBe(firstEvent.getTime());
        expect(yield* unseenIn(streamId, firstEvent.getTime())).toEqual([]);

        yield* setPostCounts(postId, { commentCount: 2, lastAppEventAt: secondEvent });

        expect(yield* unseenIn(streamId, firstEvent.getTime())).toEqual([postId]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "keeps a thread seen when a person replies after the read",
    () =>
      Effect.gen(function* () {
        const streamId = yield* seedAppStream({ teamId: ALL_HANDS_TEAM_ID });
        const appEvent = at(10);
        const reply = new Date(appEvent.getTime() + 10_000);
        const postId = yield* seedAppConversation({
          teamId: ALL_HANDS_TEAM_ID,
          appStreamId: streamId,
          lastAppActivityAt: appEvent,
        });

        yield* setPostCounts(postId, { commentCount: 1, lastAppEventAt: appEvent });
        const seenThrough = yield* seenThroughOf(postId);

        yield* runTransaction(
          adjustPostCounts({ postId, commentDelta: 1, eventDelta: 1, activityAt: reply.getTime() }),
        );
        const afterReply = yield* conversationOf(postId);

        expect(afterReply?.counts?.updatedAt).toBe(reply.getTime());
        expect(afterReply === undefined ? null : appActivityAt(afterReply)).toBe(seenThrough);
        expect(yield* unseenIn(streamId, appEvent.getTime())).toEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "falls back to the activity column, which never runs ahead of the app event stamp",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const streamId = yield* seedAppStream({ teamId: ALL_HANDS_TEAM_ID });
        const withoutCounts = yield* seedAppConversation({
          teamId: ALL_HANDS_TEAM_ID,
          appStreamId: streamId,
          lastAppActivityAt: at(20),
        });
        const unstamped = yield* seedAppConversation({
          teamId: ALL_HANDS_TEAM_ID,
          appStreamId: streamId,
          lastAppActivityAt: at(21),
        });
        const seen = yield* seedAppConversation({
          teamId: ALL_HANDS_TEAM_ID,
          appStreamId: streamId,
          lastAppActivityAt: at(5),
        });
        const throttled = yield* seedAppConversation({
          teamId: ALL_HANDS_TEAM_ID,
          appStreamId: streamId,
          lastAppActivityAt: at(9),
        });

        yield* db.teamMessageBoardPostCounts.deleteMany({ where: { id: withoutCounts } });
        yield* setPostCounts(unstamped, { commentCount: 1, lastAppEventAt: null });
        yield* setPostCounts(seen, { commentCount: 1, lastAppEventAt: at(8) });
        yield* setPostCounts(throttled, { commentCount: 1, lastAppEventAt: at(15) });

        expect(yield* unseenIn(streamId, at(10).getTime())).toEqual([
          unstamped,
          withoutCounts,
          throttled,
        ]);
        expect(yield* seenThroughOf(unstamped)).toBe(at(21).getTime());
        expect(yield* seenThroughOf(seen)).toBe(at(8).getTime());
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("posts.thisPost app stream", () => {
  it.effect(
    "relates the stream with only the caller's subscription through a non-scalar teamMember filter, since thisPost has no teamId arg",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const userId = createId();
        const memberId = createId();
        const teamMemberId = createId();
        yield* db.user.create({
          data: { id: userId, name: "Solo", email: `${userId}@example.com`, emailVerified: true },
        });
        yield* db.member.create({
          data: { id: memberId, organizationId: REINTERSECT_ORG_ID, userId, role: "member" },
        });
        yield* db.actor.create({ data: { id: memberId, kind: "member", memberId } });
        yield* db.teamMember.create({
          data: { id: teamMemberId, teamId: ALL_HANDS_TEAM_ID, memberId, role: "member" },
        });
        const streamId = yield* seedAppStream({ teamId: ALL_HANDS_TEAM_ID });
        const postId = yield* seedAppConversation({
          teamId: ALL_HANDS_TEAM_ID,
          appStreamId: streamId,
          lastAppActivityAt: at(1),
        });
        yield* seedAppStreamSubscription({
          appStreamId: streamId,
          teamMemberId: ALL_HANDS_OWNER_TEAM_MEMBER_ID,
          subscribed: true,
        });
        const soloRowId = yield* seedAppStreamSubscription({
          appStreamId: streamId,
          teamMemberId,
          subscribed: false,
        });

        const post = yield* runZQL(
          postQueries.thisPost.fn({
            args: { postId },
            ctx: { memberId, orgId: REINTERSECT_ORG_ID, userId },
          }),
        );

        expect(post).toMatchObject({
          id: postId,
          promotedAt: null,
          appStream: { id: streamId, subscriptions: { id: soloRowId, subscribed: false } },
        });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("appStreams activity and counts relations", () => {
  it("relates activity on stream roots and counts on thread roots, never through many-to-one hops", () => {
    const page = { dir: "backward", limit: 50, start: null } as const;
    const forCircle = queryRelations(
      appStreamQueries.forCircle.fn({ args: { teamId: ALL_HANDS_TEAM_ID }, ctx: brunoCtx }),
    );
    const mine = queryRelations(appStreamQueries.mine.fn({ args: undefined, ctx: brunoCtx }));
    const conversations = queryRelations(
      appStreamQueries.conversations.fn({
        args: { teamId: ALL_HANDS_TEAM_ID, excludedStreamIds: [], ...page },
        ctx: brunoCtx,
      }),
    );
    const log = queryRelations(
      appStreamQueries.log.fn({ args: { teamId: ALL_HANDS_TEAM_ID, ...page }, ctx: brunoCtx }),
    );

    expect(forCircle).toContain("appStream.activity");
    expect(mine).toContain("appStream.activity");
    expect(conversations).toContain("teamMessageBoardPost.counts");
    expect(conversations).not.toContain("teamMessageBoardPost.appStream.activity");
    expect(log).not.toContain("appStreamLogEntry.post.counts");
    expect(log).not.toContain("appStreamLogEntry.appStream.activity");
  });
});
