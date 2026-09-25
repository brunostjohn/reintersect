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
  runZQL,
  seedAppConversation,
  seedAppStream,
  seedAppStreamSubscription,
} from "#__test__/index";
import { appStreamQueries } from "#queries/appStreams";
import { postQueries } from "#queries/posts";

const brunoCtx = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };
const fabiaCtx = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID };

const at = (minute: number) => new Date(Date.UTC(2030, 0, 1, 0, minute));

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
          commentCount: 0,
        });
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
