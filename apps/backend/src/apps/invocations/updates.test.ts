import type { CircleChatStructuringRequest } from "#circleChat/types";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import { ALL_HANDS_TEAM_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import {
  APP_ANSWER_MIRROR_RESYNC_JOB,
  APP_ANSWER_STREAM_CLOSE_JOB,
  closeLapsedAppAnswerStream,
  endAppAnswerStream,
  failAppInvocation,
  resyncAppAnswerMirror,
} from "@reintersect/effect/services";
import { PosthogTest } from "@reintersect/effect/test";
import { Array, Deferred, Duration, Effect, Ref, Schema, TestClock } from "effect";
import { MEMBER } from "#apps/registry/testFixtures";
import { CircleChatStructuringScheduler } from "#circleChat/scheduling";
import { respondToAppInvocation } from "#public/apps/invocationRespond";
import { updateAppInvocation } from "#public/apps/invocationUpdate";
import {
  DEFERRED_STREAMING,
  DEPLOY_COMMAND,
  FakeInvocationApp,
  InvocationsTestLayer,
  inviteApp,
  paragraphDocument,
  runCommandAs,
  seedInvocationApp,
  writingTransaction,
} from "./testFixtures";

const CIRCLE_SURFACE = {
  kind: "circle" as const,
  circleId: ALL_HANDS_TEAM_ID,
  conversationId: null,
};

const PACE = Duration.millis(250);

const capturedEvent = (name: string) =>
  Effect.map(PosthogTest, (posthog) => posthog.getCapturedEvents).pipe(
    Effect.flatten,
    Effect.map((events) => events.filter(({ event }) => event === name)),
  );

const jobsNamed = (jobId: string) =>
  Effect.flatMap(BackgroundJobsTest, ({ getScheduledJobs }) => getScheduledJobs).pipe(
    Effect.map((jobs) => jobs.filter((job) => job.jobId === jobId)),
  );

const InteractionTokenSchema = Schema.Struct({ interactionToken: Schema.String });

const lastToken = Effect.flatMap(FakeInvocationApp, ({ calls }) => Ref.get(calls)).pipe(
  Effect.map((calls) => Schema.decodeUnknownSync(InteractionTokenSchema)(calls.at(-1)?.data)),
  Effect.map(({ interactionToken }) => interactionToken),
);

const InvocationIdSchema = Schema.Struct({ invocationId: Schema.String });

const lastInvocationId = Effect.flatMap(FakeInvocationApp, ({ calls }) => Ref.get(calls)).pipe(
  Effect.map((calls) => Schema.decodeUnknownSync(InvocationIdSchema)(calls.at(-1)?.data)),
  Effect.map(({ invocationId }) => invocationId),
);

const loadInvocation = (invocationId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.appInvocation.findUniqueOrThrow({
      where: { id: invocationId },
      include: { blocks: true, token: true },
    }),
  );

const loadComment = (id: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.teamMessageBoardPostComment.findUniqueOrThrow({
      where: { id },
      select: { content: true },
    }),
  );

type StreamedAnswer = Record<string, unknown> & { readonly visibility: "public" | "private" };

const startStreaming = Effect.fn("test.startStreaming")(function* (first: StreamedAnswer) {
  const fake = yield* FakeInvocationApp;

  const { appId, installId } = yield* seedInvocationApp();

  yield* inviteApp(installId);
  yield* Ref.set(fake.reply, Effect.succeed({ ...first, streaming: true }));

  const { invocationId } = yield* runCommandAs(MEMBER, {
    installId,
    command: DEPLOY_COMMAND.name,
    options: { service: "api", env: "prod" },
    surface: CIRCLE_SURFACE,
  });
  const token = yield* lastToken;
  const principal = {
    kind: "install" as const,
    installId,
    appId,
    workspaceId: REINTERSECT_ORG_ID,
    scopes: ["replies:write" as const, "blocks:write" as const],
  };
  const update = (answer: Parameters<typeof updateAppInvocation>[0]["payload"]["answer"]) =>
    updateAppInvocation({ principal, payload: { interactionToken: token, answer } });
  const finish = (answer: Parameters<typeof updateAppInvocation>[0]["payload"]["answer"]) =>
    updateAppInvocation({ principal, payload: { interactionToken: token, answer, final: true } });

  return { appId, installId, invocationId, token, principal, update, finish };
});

const connectAllHandsToSlack = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.teamConnection.create({
    data: {
      status: "active",
      secret: { create: { linkNonce: createId() } },
      peers: {
        create: [
          {
            kind: "reintersect",
            role: "host",
            status: "active",
            teamId: ALL_HANDS_TEAM_ID,
            organizationId: REINTERSECT_ORG_ID,
            displayName: "Reintersect",
          },
          {
            kind: "slack",
            role: "peer",
            status: "active",
            displayName: "Rocicorp",
            chatChannelId: `C${createId()}`,
          },
        ],
      },
    },
  });
});

const startMirroredDeliveries = Effect.flatMap(PrismaService, (db) =>
  db.connectDelivery.updateMany({
    where: { attemptStartedAt: null },
    data: { attemptStartedAt: new Date() },
  }),
);

const startMirroredRun = Effect.gen(function* () {
  yield* connectAllHandsToSlack;

  const run = yield* startStreaming({
    visibility: "public",
    content: paragraphDocument("Step 1"),
  });
  const messageId = (yield* loadInvocation(run.invocationId)).resultCommentId ?? "";

  yield* startMirroredDeliveries;

  return { run, messageId };
});

const pendingMirrors = (messageId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.connectDelivery.count({
      where: { sourceRowId: messageId, objectKind: "message", attemptStartedAt: null },
    }),
  );

const blockOnly = (question: string) => ({
  visibility: "public" as const,
  block: { type: "go-no-go", props: { question } },
});

const startWithBlock = startStreaming({
  visibility: "public",
  content: paragraphDocument("Rolling out"),
  block: { type: "go-no-go", props: { question: "Ship 0?" } },
});

const answerBlockProps = (invocationId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const { resultCommentId } = yield* loadInvocation(invocationId);
    const block = yield* db.integrationBlock.findFirstOrThrow({
      where: { commentId: resultCommentId ?? "" },
      select: { data: { select: { props: true } } },
    });

    return block.data?.props;
  });

const stepEvery14Minutes = <E, R>(
  steps: number,
  send: (step: number) => Effect.Effect<unknown, E, R>,
) =>
  Effect.forEach(
    Array.range(1, steps),
    (step) => TestClock.adjust(Duration.minutes(14)).pipe(Effect.andThen(send(step))),
    { discard: true },
  );

describe("invocations.update", () => {
  it.effect(
    "edits a public chat answer in place and commits the message and the run together",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const run = yield* startStreaming({
          visibility: "public",
          content: paragraphDocument("Deploying api"),
        });
        const before = yield* loadInvocation(run.invocationId);
        const syncsBefore = (yield* jobsNamed("sync-comment-to-meilisearch")).length;

        yield* TestClock.adjust(PACE);

        const updated = yield* run.update({
          visibility: "public",
          content: paragraphDocument("Deployed api"),
          notice: { tone: "success", text: "Deploy finished" },
        });
        const after = yield* loadInvocation(run.invocationId);
        const commentId = after.resultCommentId ?? "";
        const message = yield* loadComment(commentId);
        const appMessages = yield* db.teamMessageBoardPostComment.count({
          where: { author: { appInstallId: run.installId } },
        });
        const runCommit = yield* writingTransaction({
          table: "AppInvocation",
          id: run.invocationId,
        });
        const messageWrite = yield* writingTransaction({
          table: "TeamMessageBoardPostComment",
          id: commentId,
        });

        expect(updated).toEqual({ invocationId: run.invocationId, final: false });
        expect(after.resultCommentId).toBe(before.resultCommentId);
        expect(JSON.stringify(message.content)).toContain("Deployed api");
        expect(JSON.stringify(message.content)).not.toContain("Deploying api");
        expect(after.notice).toEqual({ tone: "success", text: "Deploy finished" });
        expect(appMessages).toBe(1);
        expect(messageWrite).toBe(runCommit);
        expect(yield* jobsNamed("create-comment-notifications")).toHaveLength(1);
        expect((yield* jobsNamed("sync-comment-to-meilisearch")).slice(syncsBefore)).toMatchObject([
          { payload: { commentId } },
        ]);
        expect(yield* capturedEvent("app_command_run")).toMatchObject([
          { properties: { visibility: "public", streamed: true } },
        ]);
        expect(yield* capturedEvent("app_command_stream_ended")).toEqual([]);
      }).pipe(Effect.provide(InvocationsTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "replaces a private answer's content and notice for the runner",
    () =>
      Effect.gen(function* () {
        const run = yield* startStreaming({
          visibility: "private",
          content: paragraphDocument("Checking api"),
        });

        yield* TestClock.adjust(PACE);
        yield* run.update({
          visibility: "private",
          content: paragraphDocument("api is healthy"),
          notice: { tone: "info", text: "Checked 3 regions" },
        });

        const after = yield* loadInvocation(run.invocationId);

        expect(after).toMatchObject({
          status: "Answered",
          visibility: "Private",
          resultCommentId: null,
          notice: { tone: "info", text: "Checked 3 regions" },
          expiresAt: expect.any(Date),
        });
        expect(JSON.stringify(after.privateContent)).toContain("api is healthy");
        expect(JSON.stringify(after.privateContent)).not.toContain("Checking api");
      }).pipe(Effect.provide(InvocationsTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "replaces a block's props and state and re-renders it in the same commit as the run",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const run = yield* startStreaming({
          visibility: "public",
          content: paragraphDocument("Ready to ship"),
          block: { type: "go-no-go", props: { question: "Ship api?" } },
        });
        const before = yield* loadInvocation(run.invocationId);
        const blockId = (yield* db.integrationBlock.findFirstOrThrow({
          where: { commentId: before.resultCommentId ?? "" },
          select: { id: true },
        })).id;

        yield* TestClock.adjust(PACE);
        yield* run.update({
          visibility: "public",
          block: { type: "go-no-go", props: { question: "Ship web?" } },
        });

        const block = yield* db.integrationBlock.findUniqueOrThrow({
          where: { id: blockId },
          select: {
            revision: true,
            summary: true,
            commentId: true,
            data: { select: { props: true, state: true } },
          },
        });
        const message = yield* loadComment(before.resultCommentId ?? "");
        const runCommit = yield* writingTransaction({
          table: "AppInvocation",
          id: run.invocationId,
        });
        const blockWrite = yield* writingTransaction({ table: "IntegrationBlock", id: blockId });

        expect(block).toEqual({
          revision: 1,
          summary: expect.stringContaining("Ship web?"),
          commentId: before.resultCommentId,
          data: { props: { question: "Ship web?" }, state: { status: "Ship web?" } },
        });
        expect(JSON.stringify(message.content)).toContain("Ready to ship");
        expect(JSON.stringify(message.content)).toContain(blockId);
        expect(blockWrite).toBe(runCommit);
      }).pipe(Effect.provide(InvocationsTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "refuses a different visibility or a different block, and changes nothing",
    () =>
      Effect.gen(function* () {
        const run = yield* startStreaming({
          visibility: "public",
          content: paragraphDocument("Ready to ship"),
          block: { type: "go-no-go", props: { question: "Ship api?" } },
        });
        const plain = yield* startStreaming({
          visibility: "public",
          content: paragraphDocument("Deploying api"),
        });

        const madePrivate = yield* run
          .update({ visibility: "private", content: paragraphDocument("Psst") })
          .pipe(Effect.flip);
        const otherBlock = yield* run
          .update({ visibility: "public", block: { type: "rollout", props: { percent: 5 } } })
          .pipe(Effect.flip);
        const addedBlock = yield* plain
          .update({ visibility: "public", block: { type: "go-no-go", props: { question: "?" } } })
          .pipe(Effect.flip);
        const message = yield* loadComment(
          (yield* loadInvocation(run.invocationId)).resultCommentId ?? "",
        );

        expect(madePrivate._tag).toBe("ReintersectAppInvocationVisibilityMismatchError");
        expect(otherBlock._tag).toBe("ReintersectAppInvocationBlockMismatchError");
        expect(addedBlock._tag).toBe("ReintersectAppInvocationBlockMismatchError");
        expect(JSON.stringify(message.content)).toContain("Ready to ship");
      }).pipe(Effect.provide(InvocationsTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "rate limits updates faster than one per 250ms and always accepts the final one",
    () =>
      Effect.gen(function* () {
        const run = yield* startStreaming({
          visibility: "public",
          content: paragraphDocument("Step 1"),
        });

        yield* TestClock.adjust(PACE);
        yield* run.update({ visibility: "public", content: paragraphDocument("Step 2") });

        const tooSoon = yield* run
          .update({ visibility: "public", content: paragraphDocument("Step 3") })
          .pipe(Effect.flip);

        yield* TestClock.adjust(PACE);
        yield* run.update({ visibility: "public", content: paragraphDocument("Step 3") });

        const finished = yield* run.finish({
          visibility: "public",
          content: paragraphDocument("Done"),
        });
        const message = yield* loadComment(
          (yield* loadInvocation(run.invocationId)).resultCommentId ?? "",
        );

        expect(tooSoon).toMatchObject({
          _tag: "ReintersectAppInvocationUpdateRateLimitedError",
          retryAfterMs: 250,
        });
        expect(finished).toEqual({ invocationId: run.invocationId, final: true });
        expect(JSON.stringify(message.content)).toContain("Done");
      }).pipe(Effect.provide(InvocationsTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "closes the answer after the final update, runs the edit hooks once and ends the stream once",
    () =>
      Effect.gen(function* () {
        const requests = yield* Ref.make<ReadonlyArray<CircleChatStructuringRequest>>([]);
        const recording = {
          schedule: (request: CircleChatStructuringRequest) =>
            Ref.update(requests, (all) => [...all, request]),
          steerRun: () => Effect.void,
        };

        yield* Effect.gen(function* () {
          const run = yield* startStreaming({
            visibility: "public",
            content: paragraphDocument("Deploying api"),
          });

          yield* TestClock.adjust(PACE);
          yield* run.update({ visibility: "public", content: paragraphDocument("Deploying 50%") });

          const rechecksBeforeFinal = Array.filter(
            yield* Ref.get(requests),
            ({ recheck }) => recheck !== undefined,
          );

          yield* run.finish({ visibility: "public", content: paragraphDocument("Deployed api") });

          const afterFinal = yield* run
            .update({ visibility: "public", content: paragraphDocument("One more") })
            .pipe(Effect.flip);
          const finalAgain = yield* run
            .finish({ visibility: "public", content: paragraphDocument("One more") })
            .pipe(Effect.flip);
          const invocation = yield* loadInvocation(run.invocationId);
          const message = yield* loadComment(invocation.resultCommentId ?? "");

          expect(rechecksBeforeFinal).toEqual([]);
          expect(
            Array.filter(yield* Ref.get(requests), ({ recheck }) => recheck !== undefined),
          ).toMatchObject([
            {
              teamId: ALL_HANDS_TEAM_ID,
              recheck: { messageIds: [invocation.resultCommentId] },
            },
          ]);
          expect(afterFinal._tag).toBe("ReintersectAppInvocationClosedError");
          expect(finalAgain._tag).toBe("ReintersectAppInvocationClosedError");
          expect(JSON.stringify(message.content)).toContain("Deployed api");
          yield* TestClock.adjust(Duration.minutes(16));
          yield* closeLapsedAppAnswerStream(run.invocationId);

          expect(yield* capturedEvent("app_command_run")).toMatchObject([
            { properties: { app_id: run.appId, streamed: true } },
          ]);
          expect(yield* capturedEvent("app_command_stream_ended")).toMatchObject([
            {
              properties: {
                app_id: run.appId,
                command: "deploy",
                command_surface: "circle",
                reason: "final",
                update_count: 2,
                duration_ms: Duration.toMillis(PACE),
              },
            },
          ]);
        }).pipe(Effect.provideService(CircleChatStructuringScheduler, recording));
      }).pipe(Effect.provide(InvocationsTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "records a streamed deferral's run when it defers and its end at the final update",
    () =>
      Effect.gen(function* () {
        const fake = yield* FakeInvocationApp;

        const run = yield* startStreaming({ visibility: "public" });

        yield* Ref.set(fake.reply, Effect.succeed(DEFERRED_STREAMING));

        const deferred = yield* runCommandAs(MEMBER, {
          installId: run.installId,
          command: DEPLOY_COMMAND.name,
          options: { service: "api", env: "prod" },
          surface: CIRCLE_SURFACE,
        });
        const token = yield* lastToken;

        yield* respondToAppInvocation({
          principal: run.principal,
          payload: {
            interactionToken: token,
            answer: { visibility: "private", content: paragraphDocument("Working") },
          },
        });

        const endsBeforeFinal = yield* capturedEvent("app_command_stream_ended");

        yield* updateAppInvocation({
          principal: run.principal,
          payload: {
            interactionToken: token,
            answer: { visibility: "private", content: paragraphDocument("Worked") },
            final: true,
          },
        });

        expect(endsBeforeFinal).toEqual([]);
        expect((yield* loadInvocation(deferred.invocationId)).status).toBe("Answered");
        expect(
          (yield* capturedEvent("app_command_run")).filter(
            ({ properties }) => properties?.visibility === "deferred",
          ),
        ).toMatchObject([{ properties: { deferred_visibility: "private", streamed: true } }]);
        expect(yield* capturedEvent("app_command_stream_ended")).toMatchObject([
          { properties: { reason: "final", update_count: 1 } },
        ]);
      }).pipe(Effect.provide(InvocationsTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "answers an update during delivery as pending and one to an unanswered deferral as expired, then applies it once respond lands",
    () =>
      Effect.gen(function* () {
        const fake = yield* FakeInvocationApp;

        const run = yield* startStreaming({ visibility: "public" });
        const runtime = yield* Effect.runtime<
          Effect.Effect.Context<ReturnType<typeof updateAppInvocation>> | FakeInvocationApp
        >();
        const command = {
          installId: run.installId,
          command: DEPLOY_COMMAND.name,
          options: { service: "api", env: "prod" },
          surface: CIRCLE_SURFACE,
        };
        const privately = (text: string) => ({
          visibility: "private" as const,
          content: paragraphDocument(text),
        });
        const updateWith = (interactionToken: string, text: string) =>
          updateAppInvocation({
            principal: run.principal,
            payload: { interactionToken, answer: privately(text) },
          });
        const whileRunning = yield* Deferred.make<string>();

        yield* Ref.set(
          fake.reply,
          lastToken.pipe(
            Effect.flatMap((interactionToken) => updateWith(interactionToken, "Too early")),
            Effect.match({ onFailure: ({ _tag }) => _tag, onSuccess: () => "updated" }),
            Effect.flatMap((outcome) => Deferred.succeed(whileRunning, outcome)),
            Effect.as(DEFERRED_STREAMING),
            Effect.provide(runtime),
          ),
        );

        const deferred = yield* runCommandAs(MEMBER, command);
        const token = yield* lastToken;
        const whileDeferred = yield* updateWith(token, "Still early").pipe(Effect.flip);

        yield* respondToAppInvocation({
          principal: run.principal,
          payload: { interactionToken: token, answer: privately("Working") },
        });

        const updated = yield* updateWith(token, "Worked");

        yield* Ref.set(fake.reply, Effect.succeed(DEFERRED_STREAMING));
        yield* runCommandAs(MEMBER, command);

        const abandonedToken = yield* lastToken;

        yield* TestClock.adjust(Duration.minutes(16));

        const lapsed = yield* updateWith(abandonedToken, "Too late").pipe(Effect.flip);

        expect(yield* Deferred.await(whileRunning)).toBe("ReintersectAppInteractionPendingError");
        expect(whileDeferred._tag).toBe("ReintersectAppInteractionExpiredError");
        expect(updated).toEqual({ invocationId: deferred.invocationId, final: false });
        expect(lapsed._tag).toBe("ReintersectAppInteractionExpiredError");
      }).pipe(Effect.provide(InvocationsTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "closes the stream marker again, without an end event, when a streamed answer loses its claim to a failed run",
    () =>
      Effect.gen(function* () {
        const fake = yield* FakeInvocationApp;

        const run = yield* startStreaming({ visibility: "public" });
        const runtime = yield* Effect.runtime<
          Effect.Effect.Context<ReturnType<typeof failAppInvocation>> | FakeInvocationApp
        >();
        const closesBefore = yield* jobsNamed(APP_ANSWER_STREAM_CLOSE_JOB);

        yield* Ref.set(
          fake.reply,
          lastInvocationId.pipe(
            Effect.flatMap((invocationId) =>
              failAppInvocation({ invocationId, reason: "timeout", message: null }),
            ),
            Effect.orDie,
            Effect.as({
              visibility: "public",
              content: paragraphDocument("Too late"),
              streaming: true,
            }),
            Effect.provide(runtime),
          ),
        );

        const late = yield* runCommandAs(MEMBER, {
          installId: run.installId,
          command: DEPLOY_COMMAND.name,
          options: { service: "api", env: "prod" },
          surface: CIRCLE_SURFACE,
        });

        yield* endAppAnswerStream({
          invocationId: late.invocationId,
          reason: "window_closed",
          endedAt: new Date(),
        });

        expect(yield* loadInvocation(late.invocationId)).toMatchObject({
          status: "Failed",
          failureReason: "timeout",
          resultCommentId: null,
          token: null,
        });
        expect(yield* capturedEvent("app_command_stream_ended")).toEqual([]);
        expect(yield* capturedEvent("app_command_failed")).toEqual([]);
        expect(yield* jobsNamed(APP_ANSWER_STREAM_CLOSE_JOB)).toHaveLength(closesBefore.length);
      }).pipe(Effect.provide(InvocationsTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "ends a stream that stops without final once, through the close job, when its window lapses",
    () =>
      Effect.gen(function* () {
        const run = yield* startStreaming({
          visibility: "public",
          content: paragraphDocument("Deploying api"),
        });

        yield* TestClock.adjust(PACE);
        yield* run.update({ visibility: "public", content: paragraphDocument("Deploying 50%") });
        yield* closeLapsedAppAnswerStream(run.invocationId);

        const whileOpen = yield* capturedEvent("app_command_stream_ended");
        const closeJobs = yield* jobsNamed(APP_ANSWER_STREAM_CLOSE_JOB);

        yield* TestClock.adjust(Duration.minutes(16));
        yield* closeLapsedAppAnswerStream(run.invocationId);
        yield* closeLapsedAppAnswerStream(run.invocationId);

        expect(whileOpen).toEqual([]);
        expect(closeJobs).toMatchObject([
          { payload: { invocationId: run.invocationId } },
          { payload: { invocationId: run.invocationId } },
        ]);
        expect(yield* capturedEvent("app_command_stream_ended")).toMatchObject([
          {
            properties: {
              reason: "window_closed",
              update_count: 1,
              duration_ms: Duration.toMillis(PACE) + Duration.toMillis(Duration.minutes(15)),
            },
          },
        ]);
      }).pipe(Effect.provide(InvocationsTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps the answer open for 15 minutes after each update",
    () =>
      Effect.gen(function* () {
        const run = yield* startStreaming({
          visibility: "public",
          content: paragraphDocument("Step 1"),
        });

        yield* TestClock.adjust(Duration.minutes(14));
        yield* run.update({ visibility: "public", content: paragraphDocument("Step 2") });
        yield* TestClock.adjust(Duration.minutes(14));
        yield* run.update({ visibility: "public", content: paragraphDocument("Step 3") });
        yield* TestClock.adjust(Duration.minutes(16));

        const lapsed = yield* run
          .update({ visibility: "public", content: paragraphDocument("Step 4") })
          .pipe(Effect.flip);
        const lapsedFinal = yield* run
          .finish({ visibility: "public", content: paragraphDocument("Step 4") })
          .pipe(Effect.flip);

        expect(lapsed._tag).toBe("ReintersectAppInvocationClosedError");
        expect(lapsedFinal._tag).toBe("ReintersectAppInvocationClosedError");
      }).pipe(Effect.provide(InvocationsTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "closes the answer two hours after the run started, however recent the last update",
    () =>
      Effect.gen(function* () {
        const run = yield* startStreaming({
          visibility: "public",
          content: paragraphDocument("Step 0"),
        });

        yield* Effect.forEach(
          Array.range(1, 8),
          (step) =>
            TestClock.adjust(Duration.minutes(14)).pipe(
              Effect.andThen(
                run.update({ visibility: "public", content: paragraphDocument(`Step ${step}`) }),
              ),
            ),
          { discard: true },
        );
        yield* TestClock.adjust(Duration.minutes(9));

        const pastTwoHours = yield* run
          .update({ visibility: "public", content: paragraphDocument("Step 9") })
          .pipe(Effect.flip);

        expect(pastTwoHours._tag).toBe("ReintersectAppInvocationClosedError");
      }).pipe(Effect.provide(InvocationsTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "mirrors edits inside the 3-second window once, later, with the latest content",
    () =>
      Effect.gen(function* () {
        const { run, messageId } = yield* startMirroredRun;

        yield* TestClock.adjust(PACE);
        yield* run.update({ visibility: "public", content: paragraphDocument("Step 2") });

        const leading = yield* pendingMirrors(messageId);

        yield* startMirroredDeliveries;
        yield* TestClock.adjust(PACE);
        yield* run.update({ visibility: "public", content: paragraphDocument("Step 3") });
        yield* TestClock.adjust(PACE);
        yield* run.update({ visibility: "public", content: paragraphDocument("Step 4") });

        const throttled = yield* pendingMirrors(messageId);
        const resyncs = yield* jobsNamed(APP_ANSWER_MIRROR_RESYNC_JOB);

        yield* resyncAppAnswerMirror(messageId);

        const resynced = yield* pendingMirrors(messageId);
        const message = yield* loadComment(messageId);

        yield* startMirroredDeliveries;
        yield* resyncAppAnswerMirror(messageId);

        expect(leading).toBe(1);
        expect(throttled).toBe(0);
        expect(resyncs).toMatchObject([
          { payload: { messageId }, options: { delay: 3000 - Duration.toMillis(PACE) } },
        ]);
        expect(resynced).toBe(1);
        expect(JSON.stringify(message.content)).toContain("Step 4");
        expect(yield* pendingMirrors(messageId)).toBe(0);
      }).pipe(Effect.provide(InvocationsTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "mirrors the final update immediately and turns a pending resync into a no-op",
    () =>
      Effect.gen(function* () {
        const { run, messageId } = yield* startMirroredRun;

        yield* TestClock.adjust(PACE);
        yield* run.update({ visibility: "public", content: paragraphDocument("Step 2") });
        yield* startMirroredDeliveries;
        yield* TestClock.adjust(PACE);
        yield* run.update({ visibility: "public", content: paragraphDocument("Step 3") });

        const throttled = yield* pendingMirrors(messageId);

        yield* run.finish({ visibility: "public", content: paragraphDocument("Step 3") });

        const finalMirror = yield* pendingMirrors(messageId);

        yield* startMirroredDeliveries;
        yield* resyncAppAnswerMirror(messageId);

        expect(throttled).toBe(0);
        expect(yield* jobsNamed(APP_ANSWER_MIRROR_RESYNC_JOB)).toHaveLength(1);
        expect(finalMirror).toBe(1);
        expect(yield* pendingMirrors(messageId)).toBe(0);
      }).pipe(Effect.provide(InvocationsTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "accepts block-only updates past the two-hour cap while each comes within 15 minutes",
    () =>
      Effect.gen(function* () {
        const run = yield* startWithBlock;

        yield* stepEvery14Minutes(10, (step) => run.update(blockOnly(`Ship ${step}?`)));

        expect(yield* answerBlockProps(run.invocationId)).toEqual({ question: "Ship 10?" });
      }).pipe(Effect.provide(InvocationsTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "closes text updates at the two-hour cap while the block keeps updating",
    () =>
      Effect.gen(function* () {
        const run = yield* startWithBlock;

        yield* stepEvery14Minutes(9, (step) => run.update(blockOnly(`Ship ${step}?`)));

        const text = yield* run
          .update({ visibility: "public", content: paragraphDocument("Still rolling out") })
          .pipe(Effect.flip);
        const notice = yield* run
          .update({ ...blockOnly("Ship 10?"), notice: { tone: "info", text: "90%" } })
          .pipe(Effect.flip);

        yield* TestClock.adjust(PACE);
        yield* run.update(blockOnly("Ship 10?"));

        expect(text._tag).toBe("ReintersectAppInvocationClosedError");
        expect(notice._tag).toBe("ReintersectAppInvocationClosedError");
        expect(yield* answerBlockProps(run.invocationId)).toEqual({ question: "Ship 10?" });
      }).pipe(Effect.provide(InvocationsTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "closes block-only updates after a 15-minute gap",
    () =>
      Effect.gen(function* () {
        const run = yield* startWithBlock;

        yield* TestClock.adjust(Duration.minutes(14));
        yield* run.update(blockOnly("Ship 1?"));
        yield* TestClock.adjust(Duration.minutes(16));

        const lapsed = yield* run.update(blockOnly("Ship 2?")).pipe(Effect.flip);

        expect(lapsed._tag).toBe("ReintersectAppInvocationClosedError");
        expect(yield* answerBlockProps(run.invocationId)).toEqual({ question: "Ship 1?" });
      }).pipe(Effect.provide(InvocationsTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "closes block-only updates after the final update, even past the two-hour cap",
    () =>
      Effect.gen(function* () {
        const run = yield* startWithBlock;

        yield* stepEvery14Minutes(9, (step) => run.update(blockOnly(`Ship ${step}?`)));

        const finished = yield* run.finish(blockOnly("Shipped?"));
        const afterFinal = yield* run.update(blockOnly("Ship again?")).pipe(Effect.flip);

        expect(finished).toEqual({ invocationId: run.invocationId, final: true });
        expect(afterFinal._tag).toBe("ReintersectAppInvocationClosedError");
        expect(yield* answerBlockProps(run.invocationId)).toEqual({ question: "Shipped?" });
      }).pipe(Effect.provide(InvocationsTestLayer)),
    { timeout: 60_000 },
  );
});
