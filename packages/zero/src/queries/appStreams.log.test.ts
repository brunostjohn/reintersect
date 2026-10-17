import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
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
import { createUlid, deterministicUlid } from "@reintersect/database/ulid";
import { Effect } from "effect";
import {
  appStreamActorId,
  createAllDbsLayer,
  runMutator,
  runZQL,
  seedAppConversation,
  seedAppStream,
  validParagraphContent,
} from "#__test__/index";
import { postClientMutators } from "#mutations/index";
import { appStreamQueries } from "#queries/appStreams";
import { circleChatQueries } from "#queries/circleChat";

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

interface ThreadSeed {
  readonly teamId: string;
  readonly appStreamId: string;
  readonly minute: number;
}

const seedLoggedThread = Effect.fn("test.seedLoggedThread")(function* ({
  teamId,
  appStreamId,
  minute,
}: ThreadSeed) {
  const db = yield* PrismaService;

  const postId = yield* seedAppConversation({ teamId, appStreamId, lastAppActivityAt: at(minute) });
  const id = deterministicUlid(at(minute).getTime(), postId);

  yield* db.appStreamLogEntry.create({
    data: { id, teamId, appStreamId, postId, commentId: null, createdAt: at(minute) },
  });

  return { id, postId };
});

interface ReplySeed extends ThreadSeed {
  readonly postId: string;
}

const seedLoggedReply = Effect.fn("test.seedLoggedReply")(function* ({
  teamId,
  appStreamId,
  postId,
  minute,
}: ReplySeed) {
  const db = yield* PrismaService;

  const commentId = createId();
  const id = deterministicUlid(at(minute).getTime(), commentId);

  yield* db.teamMessageBoardPostComment.create({
    data: {
      id: commentId,
      postId,
      teamId,
      authorId: appStreamActorId(appStreamId),
      content: validParagraphContent,
      repliesToId: null,
      createdAt: at(minute),
      updatedAt: at(minute),
    },
  });
  yield* db.appStreamLogEntry.create({
    data: { id, teamId, appStreamId, postId, commentId, createdAt: at(minute) },
  });

  return { id, commentId };
});

interface LogArgs {
  readonly teamId: string;
  readonly streamIds?: ReadonlyArray<string>;
  readonly search?: string;
  readonly dir?: "forward" | "backward";
  readonly limit?: number;
  readonly start?: { readonly id: string } | null;
  readonly inclusive?: boolean;
}

const logRows = (
  ctx: typeof brunoCtx,
  { dir = "forward", limit = 50, start = null, ...args }: LogArgs,
) => runZQL(appStreamQueries.log.fn({ args: { ...args, limit, dir, start }, ctx }));

const logIds = (ctx: typeof brunoCtx, args: LogArgs) =>
  logRows(ctx, args).pipe(Effect.map((rows) => rows.map(({ id }) => id)));

interface TitleSeed extends ThreadSeed {
  readonly title: string;
}

const seedTitledThread = Effect.fn("test.seedTitledThread")(function* ({
  title,
  ...seed
}: TitleSeed) {
  const db = yield* PrismaService;

  const thread = yield* seedLoggedThread(seed);

  yield* db.teamMessageBoardPost.update({
    where: { id: thread.postId },
    data: { aiGeneratedTitle: title },
  });

  return thread;
});

describe("appStreams.log", () => {
  it.effect(
    "lists a circle's app events oldest first with each event's own content, to its members only (scalar: team pinned by the teamId literal, teamMember by teamId and memberId)",
    () =>
      Effect.gen(function* () {
        const streamId = yield* seedAppStream({ teamId: FRENS_TEAM_ID });
        const frens = { teamId: FRENS_TEAM_ID, appStreamId: streamId };
        const thread = yield* seedLoggedThread({ ...frens, minute: 1 });
        const reply = yield* seedLoggedReply({ ...frens, postId: thread.postId, minute: 2 });
        const outsiderCtx = yield* sandboxBrunoCtx;
        const everyStream = { teamId: FRENS_TEAM_ID };
        const byComment = { teamId: FRENS_TEAM_ID, key: reply.commentId };

        const member = yield* logRows(brunoCtx, everyStream);
        const notInCircle = yield* logRows(fabiaCtx, everyStream);
        const otherWorkspace = yield* logRows(outsiderCtx, everyStream);
        const entry = yield* runZQL(
          appStreamQueries.logEntry.fn({ args: byComment, ctx: brunoCtx }),
        );
        const hiddenEntry = yield* runZQL(
          appStreamQueries.logEntry.fn({ args: byComment, ctx: fabiaCtx }),
        );

        expect(member.map(({ id }) => id)).toEqual([thread.id, reply.id]);
        expect(member[0]).toMatchObject({
          commentId: null,
          createdAt: at(1).getTime(),
          appStream: { id: streamId },
          post: { id: thread.postId, promotedAt: null, author: { kind: "app" } },
        });
        expect(member[0]?.comment ?? null).toBeNull();
        expect(member[1]).toMatchObject({
          commentId: reply.commentId,
          post: { id: thread.postId },
          comment: { id: reply.commentId, author: { kind: "app" } },
        });
        expect(notInCircle).toEqual([]);
        expect(otherWorkspace).toEqual([]);
        expect(entry?.id).toBe(reply.id);
        expect(hiddenEntry).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "narrows to the chosen streams and lists every stream when none is chosen",
    () =>
      Effect.gen(function* () {
        const deploysId = yield* seedAppStream({ teamId: ALL_HANDS_TEAM_ID });
        const alertsId = yield* seedAppStream({ teamId: ALL_HANDS_TEAM_ID });
        const githubId = yield* seedAppStream({ teamId: ALL_HANDS_TEAM_ID });
        const deploy = yield* seedLoggedThread({
          teamId: ALL_HANDS_TEAM_ID,
          appStreamId: deploysId,
          minute: 1,
        });
        const alert = yield* seedLoggedThread({
          teamId: ALL_HANDS_TEAM_ID,
          appStreamId: alertsId,
          minute: 2,
        });
        const pull = yield* seedLoggedThread({
          teamId: ALL_HANDS_TEAM_ID,
          appStreamId: githubId,
          minute: 3,
        });
        const allHands = { teamId: ALL_HANDS_TEAM_ID };

        expect(yield* logIds(fabiaCtx, allHands)).toEqual([deploy.id, alert.id, pull.id]);
        expect(yield* logIds(fabiaCtx, { ...allHands, streamIds: [alertsId] })).toEqual([alert.id]);
        expect(yield* logIds(fabiaCtx, { ...allHands, streamIds: [githubId, deploysId] })).toEqual([
          deploy.id,
          pull.id,
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "lists the newest event first and pages older events from the last row's id",
    () =>
      Effect.gen(function* () {
        const streamId = yield* seedAppStream({ teamId: ALL_HANDS_TEAM_ID });
        const allHands = { teamId: ALL_HANDS_TEAM_ID, appStreamId: streamId };
        const first = yield* seedLoggedThread({ ...allHands, minute: 1 });
        const reply = yield* seedLoggedReply({ ...allHands, postId: first.postId, minute: 2 });
        const second = yield* seedLoggedThread({ ...allHands, minute: 3 });
        const newest = yield* seedLoggedThread({ ...allHands, minute: 4 });
        const everyStream = { teamId: ALL_HANDS_TEAM_ID };

        const head = yield* logIds(fabiaCtx, { ...everyStream, dir: "backward", limit: 2 });
        const older = yield* logIds(fabiaCtx, {
          ...everyStream,
          dir: "backward",
          limit: 2,
          start: { id: second.id },
        });
        const fromCursor = yield* logIds(fabiaCtx, {
          ...everyStream,
          dir: "backward",
          limit: 2,
          start: { id: second.id },
          inclusive: true,
        });
        const newer = yield* logIds(fabiaCtx, {
          ...everyStream,
          limit: 2,
          start: { id: second.id },
        });

        expect(head).toEqual([newest.id, second.id]);
        expect(older).toEqual([reply.id, first.id]);
        expect(fromCursor).toEqual([second.id, reply.id]);
        expect(newer).toEqual([newest.id]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "searches thread titles, ignoring case, matching LIKE wildcards literally and reading a moved thread's chat title",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const streamId = yield* seedAppStream({ teamId: ALL_HANDS_TEAM_ID });
        const frensStreamId = yield* seedAppStream({ teamId: FRENS_TEAM_ID });
        const allHands = { teamId: ALL_HANDS_TEAM_ID, appStreamId: streamId };
        const deploy = yield* seedTitledThread({
          ...allHands,
          minute: 1,
          title: "Deploy 482 failed",
        });
        const deployReply = yield* seedLoggedReply({
          ...allHands,
          postId: deploy.postId,
          minute: 2,
        });
        const coverage = yield* seedTitledThread({
          ...allHands,
          minute: 3,
          title: "Coverage at 100%",
        });
        const upload = yield* seedTitledThread({
          ...allHands,
          minute: 4,
          title: "Uploaded 1000 files",
        });
        const flicker = yield* seedTitledThread({
          ...allHands,
          minute: 5,
          title: "Search flickers on fast typing",
        });
        yield* seedTitledThread({
          teamId: FRENS_TEAM_ID,
          appStreamId: frensStreamId,
          minute: 6,
          title: "Deploy 482 failed elsewhere",
        });
        const movedAt = Date.now();

        yield* runMutator(postClientMutators.promote, {
          args: {
            postId: flicker.postId,
            eventId: createUlid(movedAt),
            createdAt: movedAt,
            subscriberId: createId(),
          },
          ctx: brunoCtx,
        });
        yield* db.conversationCard.update({
          where: { id: flicker.postId },
          data: { titleText: "Renamed in the chat" },
        });
        const searchFor = (search: string) =>
          logIds(brunoCtx, { teamId: ALL_HANDS_TEAM_ID, search });

        expect(yield* searchFor("DEPLOY 482")).toEqual([deploy.id, deployReply.id]);
        expect(yield* searchFor("0%")).toEqual([coverage.id]);
        expect(yield* searchFor("1000 f")).toEqual([upload.id]);
        expect(yield* searchFor("renamed in")).toEqual([flicker.id]);
        expect(yield* searchFor("flickers")).toEqual([flicker.id]);
        expect(yield* searchFor("nothing like this")).toEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "keeps its rows when a thread moves into the chat and shows the conversation through them",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const streamId = yield* seedAppStream({ teamId: ALL_HANDS_TEAM_ID });
        const allHands = { teamId: ALL_HANDS_TEAM_ID, appStreamId: streamId };
        const thread = yield* seedLoggedThread({ ...allHands, minute: 1 });
        const reply = yield* seedLoggedReply({ ...allHands, postId: thread.postId, minute: 2 });
        const everyStream = { teamId: ALL_HANDS_TEAM_ID };
        const cardOf = runZQL(
          circleChatQueries.streamCard.fn({
            args: { teamId: ALL_HANDS_TEAM_ID, postId: thread.postId },
            ctx: brunoCtx,
          }),
        );
        const before = yield* logRows(brunoCtx, everyStream);
        const cardBefore = yield* cardOf;
        const movedAt = Date.now();

        yield* runMutator(postClientMutators.promote, {
          args: {
            postId: thread.postId,
            eventId: createUlid(movedAt),
            createdAt: movedAt,
            subscriberId: createId(),
          },
          ctx: brunoCtx,
        });
        const after = yield* logRows(brunoCtx, everyStream);
        const cardAfter = yield* cardOf;
        const anchor = yield* db.circleStreamEntry.findUnique({
          where: { postId: thread.postId },
        });

        expect(before.map(({ id }) => id)).toEqual([thread.id, reply.id]);
        expect(before[0]?.post).toMatchObject({ promotedAt: null, promotedByMemberId: null });
        expect(before[0]?.post).not.toHaveProperty("card");
        expect(cardBefore ?? null).toBeNull();
        expect(after.map(({ id }) => id)).toEqual([thread.id, reply.id]);
        expect(after.map(({ post }) => post)).toMatchObject(
          [thread, reply].map(() => ({
            id: thread.postId,
            promotedAt: movedAt,
            promotedByMemberId: BRUNO_MEMBER_ID,
          })),
        );
        expect(cardAfter).toMatchObject({ id: thread.postId, phase: "discussing" });
        expect(after[0]?.post?.streamEntry?.id ?? null).toBe(anchor?.id ?? null);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "loads each event's own reactions: the thread's on its opening row, a reply's on the reply",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const streamId = yield* seedAppStream({ teamId: ALL_HANDS_TEAM_ID });
        const allHands = { teamId: ALL_HANDS_TEAM_ID, appStreamId: streamId };
        const thread = yield* seedLoggedThread({ ...allHands, minute: 1 });
        const reply = yield* seedLoggedReply({ ...allHands, postId: thread.postId, minute: 2 });
        const teamMember = yield* db.teamMember.findFirstOrThrow({
          where: { teamId: ALL_HANDS_TEAM_ID, memberId: BRUNO_MEMBER_ID },
        });

        yield* db.teamMessageBoardPostReaction.create({
          data: {
            id: createId(),
            postId: thread.postId,
            emoji: "👀",
            createdByTeamMemberId: teamMember.id,
          },
        });
        yield* db.teamMessageBoardPostCommentReaction.create({
          data: {
            id: createId(),
            commentId: reply.commentId,
            emoji: "🔥",
            createdByTeamMemberId: teamMember.id,
          },
        });

        const [opening, replied] = yield* logRows(fabiaCtx, { teamId: ALL_HANDS_TEAM_ID });

        expect(opening?.post?.reactions.map(({ emoji }) => emoji)).toEqual(["👀"]);
        expect(replied?.comment?.reactions.map(({ emoji }) => emoji)).toEqual(["🔥"]);
        expect(replied?.comment?.reactions[0]?.createdByTeamMember?.member?.id).toBe(
          BRUNO_MEMBER_ID,
        );
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "drops a thread's rows from the log once the thread moves to another circle, for every reader",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const streamId = yield* seedAppStream({ teamId: ALL_HANDS_TEAM_ID });
        const allHands = { teamId: ALL_HANDS_TEAM_ID, appStreamId: streamId };
        const moved = yield* seedLoggedThread({ ...allHands, minute: 1 });
        const reply = yield* seedLoggedReply({ ...allHands, postId: moved.postId, minute: 2 });
        const stayed = yield* seedLoggedThread({ ...allHands, minute: 3 });
        const everyStream = { teamId: ALL_HANDS_TEAM_ID };
        const entryFor = (ctx: typeof brunoCtx, key: string) =>
          runZQL(appStreamQueries.logEntry.fn({ args: { teamId: ALL_HANDS_TEAM_ID, key }, ctx }));

        yield* db.teamMessageBoardPost.update({
          where: { id: moved.postId },
          data: { teamId: FRENS_TEAM_ID },
        });
        yield* db.teamMessageBoardPostComment.updateMany({
          where: { postId: moved.postId },
          data: { teamId: FRENS_TEAM_ID },
        });

        expect(yield* logIds(brunoCtx, everyStream)).toEqual([stayed.id]);
        expect(yield* logIds(fabiaCtx, everyStream)).toEqual([stayed.id]);
        expect(yield* entryFor(brunoCtx, moved.id)).toBeUndefined();
        expect(yield* entryFor(fabiaCtx, moved.id)).toBeUndefined();
        expect(yield* entryFor(fabiaCtx, reply.commentId)).toBeUndefined();
        expect((yield* entryFor(fabiaCtx, stayed.id))?.id).toBe(stayed.id);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});
