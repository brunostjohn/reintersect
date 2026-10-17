import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { CIRCLE_CHAT_FLAG } from "@reintersect/effect/schema";
import {
  AppDeliveryTimeoutError,
  AppDevServerOfflineError,
  AppInvocationNotFoundError,
  AppInvocationRejectedError,
} from "@reintersect/effect/services";
import {
  ConfigProvider,
  Deferred,
  Duration,
  Effect,
  Exit,
  Fiber,
  Ref,
  Schema,
  TestClock,
} from "effect";
import { MEMBER, OWNER } from "#apps/registry/testFixtures";
import { createAppReply } from "#public/apps/appReplies";
import { respondToAppInvocation } from "#public/apps/invocationRespond";
import { applyInvocationAnswer } from "./answer";
import { capturedEvent, capturedEventsSettled } from "./capturedEvents";
import { loadInstallOfInvocation } from "./install";
import {
  DEFERRED,
  DEFERRED_PUBLICLY,
  DEPLOY_COMMAND,
  FakeInvocationApp,
  type InvocationReply,
  InvocationsTestLayer,
  inviteApp,
  paragraphDocument,
  runCommandAs,
  seedConversation,
  seedInvocationApp,
  shareAs,
  writingTransaction,
} from "./testFixtures";

const chatFlagSwitchable = Effect.withConfigProvider(
  ConfigProvider.fromMap(new Map([["IN_PLAYWRIGHT", "true"]])).pipe(
    ConfigProvider.orElse(() => ConfigProvider.fromEnv()),
  ),
);

const CIRCLE_SURFACE = {
  kind: "circle" as const,
  circleId: ALL_HANDS_TEAM_ID,
  conversationId: null,
};

const DEPLOY_OPTIONS = { service: "api", env: "prod" };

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

const principalFor = (installId: string, appId: string) => ({
  kind: "install" as const,
  installId,
  appId,
  workspaceId: REINTERSECT_ORG_ID,
  scopes: ["replies:write" as const, "blocks:write" as const],
});

const loadInvocation = (invocationId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.appInvocation.findUniqueOrThrow({
      where: { id: invocationId },
      include: { blocks: true, token: true },
    }),
  );

describe("RunAppCommand", () => {
  it.effect(
    "validates typed options, delivers command.run and posts a public answer as a chat message",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const fake = yield* FakeInvocationApp;

        const { appId, installId } = yield* seedInvocationApp();

        yield* inviteApp(installId);
        yield* Ref.set(
          fake.reply,
          Effect.succeed({ visibility: "public", content: paragraphDocument("Deploying api") }),
        );

        const { invocationId } = yield* runCommandAs(MEMBER, {
          installId,
          command: DEPLOY_COMMAND.name,
          options: DEPLOY_OPTIONS,
          surface: CIRCLE_SURFACE,
        });
        const invocation = yield* loadInvocation(invocationId);
        const message = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
          where: { id: invocation.resultCommentId ?? "" },
          select: {
            teamId: true,
            postId: true,
            filing: true,
            author: { select: { kind: true, appInstallId: true } },
            streamEntry: { select: { teamId: true } },
          },
        });
        const [call] = yield* Ref.get(fake.calls);

        expect(invocation).toMatchObject({
          kind: "Command",
          name: "deploy",
          status: "Answered",
          visibility: "Public",
          optionsSummary: "api · Production",
          invokerMemberId: FABIA_MEMBER_ID,
          teamId: ALL_HANDS_TEAM_ID,
          token: { respondBy: expect.any(Date) },
        });
        expect(message).toEqual({
          teamId: ALL_HANDS_TEAM_ID,
          postId: null,
          filing: "pending",
          author: { kind: "app", appInstallId: installId },
          streamEntry: { teamId: ALL_HANDS_TEAM_ID },
        });
        expect(call).toMatchObject({
          type: "command.run",
          installId,
          actorMemberId: FABIA_MEMBER_ID,
          data: {
            command: "deploy",
            options: DEPLOY_OPTIONS,
            surface: CIRCLE_SURFACE,
            invocationId,
            interactionToken: expect.stringMatching(/^reiinv_/),
          },
        });
        expect(yield* capturedEvent("app_command_run")).toMatchObject([
          {
            properties: {
              app_id: appId,
              command: "deploy",
              command_surface: "circle",
              visibility: "public",
              streamed: false,
            },
          },
        ]);
      }).pipe(Effect.provide(InvocationsTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "rejects a missing option before calling the app, then invites the app to the private circle it runs in",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const fake = yield* FakeInvocationApp;

        const { installId } = yield* seedInvocationApp();
        const command = { installId, command: DEPLOY_COMMAND.name, surface: CIRCLE_SURFACE };
        const invitations = db.appEventSubscription.count({
          where: { installId, type: "circle.invited", teamId: ALL_HANDS_TEAM_ID },
        });

        const missing = yield* runCommandAs(MEMBER, {
          ...command,
          options: { service: "api" },
        }).pipe(Effect.exit);
        const invitedBeforeRun = yield* invitations;
        const callsBeforeRun = yield* Ref.get(fake.calls);
        const ran = yield* runCommandAs(MEMBER, { ...command, options: DEPLOY_OPTIONS });

        expect(missing).toStrictEqual(
          Exit.fail(new AppInvocationRejectedError({ reason: "missing", option: "env" })),
        );
        expect(invitedBeforeRun).toBe(0);
        expect(callsBeforeRun).toEqual([]);
        expect(yield* invitations).toBe(1);
        expect(yield* loadInvocation(ran.invocationId)).toMatchObject({
          status: "Answered",
          teamId: ALL_HANDS_TEAM_ID,
        });
      }).pipe(Effect.provide(InvocationsTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps a private answer for the invoker with its block, and moves the block when shared",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const fake = yield* FakeInvocationApp;

        const { installId } = yield* seedInvocationApp();

        yield* inviteApp(installId);
        yield* Ref.set(
          fake.reply,
          Effect.succeed({
            visibility: "private",
            content: paragraphDocument("Only for you"),
            block: { type: "go-no-go", props: { question: "Ship api?" } },
          }),
        );

        const { invocationId } = yield* runCommandAs(MEMBER, {
          installId,
          command: DEPLOY_COMMAND.name,
          options: DEPLOY_OPTIONS,
          surface: CIRCLE_SURFACE,
        });
        const privately = yield* loadInvocation(invocationId);
        const strangerShare = yield* shareAs(OWNER, invocationId).pipe(Effect.exit);

        yield* shareAs(MEMBER, invocationId);

        const shared = yield* loadInvocation(invocationId);
        const block = yield* db.integrationBlock.findUniqueOrThrow({
          where: { id: privately.blocks[0]?.id ?? "" },
          select: { invocationId: true, commentId: true, teamId: true },
        });
        const shareCommit = yield* writingTransaction({ table: "AppInvocation", id: invocationId });
        const shareWrites = [
          yield* writingTransaction({
            table: "TeamMessageBoardPostComment",
            id: shared.resultCommentId ?? "",
          }),
          yield* writingTransaction({
            table: "IntegrationBlock",
            id: privately.blocks[0]?.id ?? "",
          }),
        ];

        expect(shareWrites).toEqual([shareCommit, shareCommit]);
        expect(privately).toMatchObject({
          status: "Answered",
          visibility: "Private",
          resultCommentId: null,
          privateContent: { type: "doc" },
          expiresAt: expect.any(Date),
          blocks: [{ invocationId, commentId: null, postId: null, messageId: null }],
        });
        expect(strangerShare).toStrictEqual(
          Exit.fail(new AppInvocationRejectedError({ reason: "missing" })),
        );
        expect(shared).toMatchObject({
          visibility: "Public",
          privateContent: null,
          expiresAt: null,
          resultCommentId: expect.any(String),
        });
        expect(block).toEqual({
          invocationId: null,
          commentId: shared.resultCommentId,
          teamId: ALL_HANDS_TEAM_ID,
        });
      }).pipe(Effect.provide(InvocationsTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "stores an answer's notice for the runner, including a notice-only answer, until it expires",
    () =>
      Effect.gen(function* () {
        const fake = yield* FakeInvocationApp;

        const { installId } = yield* seedInvocationApp();
        const command = {
          installId,
          command: DEPLOY_COMMAND.name,
          options: DEPLOY_OPTIONS,
          surface: CIRCLE_SURFACE,
        };

        yield* Ref.set(
          fake.reply,
          Effect.succeed({
            visibility: "public",
            content: paragraphDocument("Deploying api"),
            notice: { tone: "info", text: "Deploy queued" },
          }),
        );

        const withContent = yield* runCommandAs(MEMBER, command);

        yield* Ref.set(
          fake.reply,
          Effect.succeed({
            visibility: "public",
            notice: { tone: "success", text: "Deployed api" },
          }),
        );

        const noticeOnly = yield* runCommandAs(MEMBER, command);

        yield* Ref.set(
          fake.reply,
          Effect.succeed({
            visibility: "private",
            content: paragraphDocument("Only for you"),
            notice: { tone: "warning", text: "Staging is behind" },
          }),
        );

        const privately = yield* runCommandAs(MEMBER, command);
        const beforeShare = yield* loadInvocation(privately.invocationId);

        yield* shareAs(MEMBER, privately.invocationId);

        expect(yield* loadInvocation(withContent.invocationId)).toMatchObject({
          status: "Answered",
          visibility: "Public",
          resultCommentId: expect.any(String),
          notice: { tone: "info", text: "Deploy queued" },
          expiresAt: expect.any(Date),
        });
        expect(yield* loadInvocation(noticeOnly.invocationId)).toMatchObject({
          status: "Answered",
          visibility: "Public",
          resultCommentId: null,
          notice: { tone: "success", text: "Deployed api" },
          expiresAt: expect.any(Date),
        });
        expect(beforeShare).toMatchObject({
          visibility: "Private",
          notice: { tone: "warning", text: "Staging is behind" },
        });
        expect(yield* loadInvocation(privately.invocationId)).toMatchObject({
          status: "Answered",
          visibility: "Public",
          notice: null,
          expiresAt: null,
        });
      }).pipe(Effect.provide(InvocationsTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "answers a deferral within the respond window and refuses it after",
    () =>
      Effect.gen(function* () {
        const fake = yield* FakeInvocationApp;

        const { appId, installId } = yield* seedInvocationApp();
        const principal = principalFor(installId, appId);
        const command = {
          installId,
          command: DEPLOY_COMMAND.name,
          options: DEPLOY_OPTIONS,
          surface: CIRCLE_SURFACE,
        };
        const answer = { visibility: "public" as const, content: paragraphDocument("Deployed") };

        yield* inviteApp(installId);
        yield* Ref.set(fake.reply, Effect.succeed(DEFERRED));

        const first = yield* runCommandAs(MEMBER, command);
        const firstToken = yield* lastToken;
        const deferred = yield* loadInvocation(first.invocationId);

        yield* respondToAppInvocation({
          principal,
          payload: { interactionToken: firstToken, answer },
        });

        const answered = yield* loadInvocation(first.invocationId);
        const again = yield* respondToAppInvocation({
          principal,
          payload: { interactionToken: firstToken, answer },
        }).pipe(Effect.flip);

        const late = yield* runCommandAs(MEMBER, command);
        const lateToken = yield* lastToken;

        yield* TestClock.adjust(Duration.minutes(16));

        const expired = yield* respondToAppInvocation({
          principal,
          payload: { interactionToken: lateToken, answer },
        }).pipe(Effect.flip);

        expect(deferred).toMatchObject({ status: "Deferred", visibility: "Private" });
        expect(answered).toMatchObject({
          status: "Answered",
          visibility: "Public",
          resultCommentId: expect.any(String),
        });
        expect(again._tag).toBe("ReintersectAppInteractionExpiredError");
        expect(expired._tag).toBe("ReintersectAppInteractionExpiredError");
        expect((yield* loadInvocation(late.invocationId)).status).toBe("Deferred");
        expect(yield* capturedEvent("app_command_run")).toMatchObject([
          { properties: { visibility: "deferred", deferred_visibility: "private" } },
          { properties: { visibility: "deferred", deferred_visibility: "private" } },
        ]);
      }).pipe(Effect.provide(InvocationsTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "stores the deferral's visibility, then keeps each answer's own visibility",
    () =>
      Effect.gen(function* () {
        const fake = yield* FakeInvocationApp;

        const { appId, installId } = yield* seedInvocationApp();
        const principal = principalFor(installId, appId);
        const command = {
          installId,
          command: DEPLOY_COMMAND.name,
          options: DEPLOY_OPTIONS,
          surface: CIRCLE_SURFACE,
        };

        yield* inviteApp(installId);
        yield* Ref.set(fake.reply, Effect.succeed(DEFERRED));

        const quiet = yield* runCommandAs(MEMBER, command);
        const quietToken = yield* lastToken;
        const quietDeferral = yield* loadInvocation(quiet.invocationId);

        yield* respondToAppInvocation({
          principal,
          payload: {
            interactionToken: quietToken,
            answer: { visibility: "public", content: paragraphDocument("Deployed for everyone") },
          },
        });

        yield* Ref.set(fake.reply, Effect.succeed(DEFERRED_PUBLICLY));

        const loud = yield* runCommandAs(MEMBER, command);
        const loudToken = yield* lastToken;
        const loudDeferral = yield* loadInvocation(loud.invocationId);

        yield* respondToAppInvocation({
          principal,
          payload: {
            interactionToken: loudToken,
            answer: { visibility: "private", content: paragraphDocument("Only for you") },
          },
        });

        const failing = yield* runCommandAs(MEMBER, command);
        const failingToken = yield* lastToken;

        yield* respondToAppInvocation({
          principal,
          payload: {
            interactionToken: failingToken,
            answer: { visibility: "private", notice: { tone: "danger", text: "Deploy failed" } },
          },
        });

        expect(quietDeferral).toMatchObject({ status: "Deferred", visibility: "Private" });
        expect(yield* loadInvocation(quiet.invocationId)).toMatchObject({
          status: "Answered",
          visibility: "Public",
          resultCommentId: expect.any(String),
          privateContent: null,
        });
        expect(loudDeferral).toMatchObject({
          status: "Deferred",
          visibility: "Public",
          privateContent: null,
          notice: null,
        });
        expect(yield* loadInvocation(loud.invocationId)).toMatchObject({
          status: "Answered",
          visibility: "Private",
          resultCommentId: null,
          privateContent: { type: "doc" },
        });
        expect(yield* loadInvocation(failing.invocationId)).toMatchObject({
          status: "Failed",
          visibility: null,
          failureMessage: "Deploy failed",
        });
        expect(yield* capturedEvent("app_command_run")).toMatchObject([
          { properties: { visibility: "deferred", deferred_visibility: "private" } },
          { properties: { visibility: "deferred", deferred_visibility: "public" } },
          { properties: { visibility: "deferred", deferred_visibility: "public" } },
        ]);
      }).pipe(Effect.provide(InvocationsTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "records an answer sent through respond while the run is still running, and a late reply neither changes it nor reports a failure",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const fake = yield* FakeInvocationApp;

        const { appId, installId } = yield* seedInvocationApp();
        const principal = principalFor(installId, appId);
        const runtime = yield* Effect.runtime<
          Effect.Effect.Context<ReturnType<typeof respondToAppInvocation>> | FakeInvocationApp
        >();
        const command = {
          installId,
          command: DEPLOY_COMMAND.name,
          options: DEPLOY_OPTIONS,
          surface: CIRCLE_SURFACE,
        };
        const answer = { visibility: "public" as const, content: paragraphDocument("Deployed") };
        const respondingFirst = (lateReply: InvocationReply) =>
          lastToken.pipe(
            Effect.flatMap((interactionToken) =>
              respondToAppInvocation({ principal, payload: { interactionToken, answer } }),
            ),
            Effect.orDie,
            Effect.zipRight(lateReply),
            Effect.provide(runtime),
          );
        const appMessages = db.teamMessageBoardPostComment.count({
          where: { author: { appInstallId: installId } },
        });

        yield* inviteApp(installId);
        yield* Ref.set(fake.reply, respondingFirst(Effect.succeed(DEFERRED_PUBLICLY)));

        const lateDeferral = yield* runCommandAs(MEMBER, command);

        yield* Ref.set(
          fake.reply,
          respondingFirst(
            Effect.succeed({ visibility: "public", content: paragraphDocument("Deployed again") }),
          ),
        );

        const lateAnswer = yield* runCommandAs(MEMBER, command);

        yield* Ref.set(
          fake.reply,
          respondingFirst(
            Effect.fail(new AppDeliveryTimeoutError({ deliveryClass: "interactive" })),
          ),
        );

        const lateTimeout = yield* runCommandAs(MEMBER, command);

        expect(yield* loadInvocation(lateDeferral.invocationId)).toMatchObject({
          status: "Answered",
          visibility: "Public",
          expiresAt: null,
          resultCommentId: expect.any(String),
          token: { respondBy: expect.any(Date) },
        });
        expect(yield* loadInvocation(lateAnswer.invocationId)).toMatchObject({
          status: "Answered",
          visibility: "Public",
          resultCommentId: expect.any(String),
          token: { respondBy: expect.any(Date) },
        });
        expect(yield* loadInvocation(lateTimeout.invocationId)).toMatchObject({
          status: "Answered",
          failureReason: null,
          resultCommentId: expect.any(String),
          token: { respondBy: expect.any(Date) },
        });
        expect(yield* appMessages).toBe(3);
        expect(yield* capturedEvent("app_command_failed")).toEqual([]);
        expect(yield* capturedEvent("app_command_run")).toMatchObject([
          { properties: { visibility: "deferred", deferred_visibility: "public" } },
        ]);
      }).pipe(Effect.provide(InvocationsTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "settles a run after its caller went away, failing it as timed out when the app never answers",
    () =>
      Effect.gen(function* () {
        const fake = yield* FakeInvocationApp;

        const { installId } = yield* seedInvocationApp();
        const delivered = yield* Deferred.make<void>();
        const deadline = yield* Deferred.make<void>();

        yield* inviteApp(installId);
        yield* Ref.set(
          fake.reply,
          Deferred.succeed(delivered, undefined).pipe(
            Effect.zipRight(Deferred.await(deadline)),
            Effect.zipRight(
              Effect.fail(new AppDeliveryTimeoutError({ deliveryClass: "interactive" })),
            ),
          ),
        );

        const caller = yield* Effect.fork(
          runCommandAs(MEMBER, {
            installId,
            command: DEPLOY_COMMAND.name,
            options: DEPLOY_OPTIONS,
            surface: CIRCLE_SURFACE,
          }),
        );

        yield* Deferred.await(delivered);
        yield* Fiber.interrupt(caller);
        yield* Deferred.succeed(deadline, undefined);

        const failures = yield* capturedEventsSettled("app_command_failed");
        const invocationId = yield* lastInvocationId;

        expect(yield* loadInvocation(invocationId)).toMatchObject({
          status: "Failed",
          failureReason: "timeout",
          token: null,
        });
        expect(failures).toMatchObject([{ properties: { command: "deploy", reason: "timeout" } }]);
      }).pipe(Effect.provide(InvocationsTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "records an offline dev server and an app's own error as failed invocations",
    () =>
      Effect.gen(function* () {
        const fake = yield* FakeInvocationApp;

        const { installId } = yield* seedInvocationApp();
        const command = {
          installId,
          command: DEPLOY_COMMAND.name,
          options: DEPLOY_OPTIONS,
          surface: CIRCLE_SURFACE,
        };

        yield* inviteApp(installId);
        yield* Ref.set(fake.reply, Effect.fail(new AppDevServerOfflineError({ installId })));

        const offline = yield* runCommandAs(MEMBER, command);

        yield* Ref.set(
          fake.reply,
          Effect.succeed({
            visibility: "private",
            notice: { tone: "danger", text: "Production is frozen" },
          }),
        );

        const refused = yield* runCommandAs(MEMBER, command);

        expect(yield* loadInvocation(offline.invocationId)).toMatchObject({
          status: "Failed",
          failureReason: "dev_offline",
          failureMessage: null,
        });
        expect(yield* loadInvocation(refused.invocationId)).toMatchObject({
          status: "Failed",
          failureReason: "app_error",
          failureMessage: "Production is frozen",
        });
        expect(yield* capturedEvent("app_command_failed")).toMatchObject([
          { properties: { command: "deploy", reason: "dev_server_offline" } },
          { properties: { command: "deploy", reason: "app_error" } },
        ]);
      }).pipe(Effect.provide(InvocationsTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "posts a DM command answer as the app's message in that DM",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const fake = yield* FakeInvocationApp;

        const { appId, installId } = yield* seedInvocationApp();

        yield* Ref.set(
          fake.reply,
          Effect.succeed({ visibility: "public", content: paragraphDocument("Deploying api") }),
        );

        const { invocationId } = yield* runCommandAs(MEMBER, {
          installId,
          command: DEPLOY_COMMAND.name,
          options: DEPLOY_OPTIONS,
          surface: { kind: "dm", partnerMemberId: BRUNO_MEMBER_ID },
        });
        const invocation = yield* loadInvocation(invocationId);
        const message = yield* db.memberChatMessage.findUniqueOrThrow({
          where: { id: invocation.resultMessageId ?? "" },
          select: { kind: true, systemData: true, fromMemberId: true, toMemberId: true },
        });

        expect(invocation).toMatchObject({
          partnerMemberId: BRUNO_MEMBER_ID,
          teamId: null,
          visibility: "Public",
        });
        expect(message).toEqual({
          kind: "system",
          systemData: { type: "app", appId, installId, invocationId },
          fromMemberId: FABIA_MEMBER_ID,
          toMemberId: BRUNO_MEMBER_ID,
        });
      }).pipe(Effect.provide(InvocationsTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "commits the claim, the answer and the run's link in one transaction, and writes nothing for an answered run",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const fake = yield* FakeInvocationApp;

        const { installId } = yield* seedInvocationApp();
        const command = { installId, command: DEPLOY_COMMAND.name, options: DEPLOY_OPTIONS };
        const answer = { visibility: "public" as const, content: paragraphDocument("Deploying") };
        const appMessages = db.teamMessageBoardPostComment.count({
          where: { author: { appInstallId: installId } },
        });

        yield* inviteApp(installId);
        yield* Ref.set(fake.reply, Effect.succeed(answer));

        const inCircle = yield* runCommandAs(MEMBER, { ...command, surface: CIRCLE_SURFACE });
        const inDm = yield* runCommandAs(MEMBER, {
          ...command,
          surface: { kind: "dm", partnerMemberId: BRUNO_MEMBER_ID },
        });

        yield* Ref.set(
          fake.reply,
          Effect.succeed({
            visibility: "private",
            content: paragraphDocument("Only for you"),
            block: { type: "go-no-go", props: { question: "Ship api?" } },
          }),
        );

        const privately = yield* runCommandAs(MEMBER, { ...command, surface: CIRCLE_SURFACE });
        const circleRun = yield* loadInvocation(inCircle.invocationId);
        const dmRun = yield* loadInvocation(inDm.invocationId);
        const privateRun = yield* loadInvocation(privately.invocationId);
        const entry = yield* db.circleStreamEntry.findUniqueOrThrow({
          where: { messageId: circleRun.resultCommentId ?? "" },
          select: { id: true },
        });
        const circleCommit = yield* writingTransaction({
          table: "AppInvocation",
          id: circleRun.id,
        });
        const circleWrites = [
          yield* writingTransaction({
            table: "TeamMessageBoardPostComment",
            id: circleRun.resultCommentId ?? "",
          }),
          yield* writingTransaction({ table: "CircleStreamEntry", id: entry.id }),
        ];
        const dmCommit = yield* writingTransaction({ table: "AppInvocation", id: dmRun.id });
        const dmWrite = yield* writingTransaction({
          table: "MemberChatMessage",
          id: dmRun.resultMessageId ?? "",
        });
        const privateCommit = yield* writingTransaction({
          table: "AppInvocation",
          id: privateRun.id,
        });
        const privateBlockWrite = yield* writingTransaction({
          table: "IntegrationBlock",
          id: privateRun.blocks[0]?.id ?? "",
        });
        const messagesBefore = yield* appMessages;
        const install = yield* loadInstallOfInvocation(installId);
        const again = yield* applyInvocationAnswer({ invocation: circleRun, install, answer }).pipe(
          Effect.exit,
        );

        expect(circleRun).toMatchObject({
          status: "Answered",
          visibility: "Public",
          token: { respondBy: expect.any(Date) },
        });
        expect(circleWrites).toEqual([circleCommit, circleCommit]);
        expect(dmWrite).toBe(dmCommit);
        expect(privateBlockWrite).toBe(privateCommit);
        expect([dmCommit, privateCommit]).not.toContain(circleCommit);
        expect(again).toStrictEqual(
          Exit.fail(new AppInvocationNotFoundError({ invocationId: circleRun.id })),
        );
        expect(yield* appMessages).toBe(messagesBefore);
        expect(yield* loadInvocation(circleRun.id)).toMatchObject({
          status: "Answered",
          resultCommentId: circleRun.resultCommentId,
        });
      }).pipe(Effect.provide(InvocationsTestLayer)),
    { timeout: 60_000 },
  );
});

describe("app writes into chat circles", () => {
  it.effect(
    "lands a reply sent with only a circleId as an unfiled chat message with a stream entry",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { appId, installId } = yield* seedInvocationApp();

        yield* inviteApp(installId);

        const reply = yield* createAppReply({
          principal: principalFor(installId, appId),
          payload: { circleId: ALL_HANDS_TEAM_ID, content: paragraphDocument("Build passed") },
        });
        const row = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
          where: { id: reply.id },
          select: {
            teamId: true,
            postId: true,
            filing: true,
            streamEntry: { select: { id: true } },
          },
        });

        expect(reply).toMatchObject({
          circleId: ALL_HANDS_TEAM_ID,
          conversationId: null,
          parentReplyId: null,
        });
        expect(row).toEqual({
          teamId: ALL_HANDS_TEAM_ID,
          postId: null,
          filing: "pending",
          streamEntry: { id: expect.any(String) },
        });
      }).pipe(Effect.provide(InvocationsTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps board behaviour while circle chat is off: conversation replies, no circle-only writes",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { appId, installId } = yield* seedInvocationApp();
        const principal = principalFor(installId, appId);
        const postId = yield* seedConversation();

        yield* inviteApp(installId);
        yield* db.organization.update({
          where: { id: REINTERSECT_ORG_ID },
          data: { metadata: JSON.stringify({ e2eFlagsOff: [CIRCLE_CHAT_FLAG] }) },
        });

        const circleOnly = yield* createAppReply({
          principal,
          payload: { circleId: ALL_HANDS_TEAM_ID, content: paragraphDocument("Build passed") },
        }).pipe(Effect.flip, chatFlagSwitchable);
        const onConversation = yield* createAppReply({
          principal,
          payload: { conversationId: postId, content: paragraphDocument("Build passed") },
        }).pipe(chatFlagSwitchable);
        const command = yield* runCommandAs(MEMBER, {
          installId,
          command: DEPLOY_COMMAND.name,
          options: DEPLOY_OPTIONS,
          surface: CIRCLE_SURFACE,
        }).pipe(Effect.exit, chatFlagSwitchable);
        const row = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
          where: { id: onConversation.id },
          select: { teamId: true, postId: true, streamEntry: { select: { id: true } } },
        });

        expect(circleOnly._tag).toBe("ReintersectAppCircleNotFoundError");
        expect(row).toEqual({ teamId: null, postId, streamEntry: null });
        expect(command).toStrictEqual(
          Exit.fail(new AppInvocationRejectedError({ reason: "unavailable" })),
        );
      }).pipe(Effect.provide(InvocationsTestLayer)),
    { timeout: 60_000 },
  );
});
