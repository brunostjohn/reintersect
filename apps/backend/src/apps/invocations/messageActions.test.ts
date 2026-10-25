import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { AppDevServerOfflineError, AppInvocationRejectedError } from "@reintersect/effect/services";
import { Deferred, Effect, Exit, Fiber, Ref, Schema } from "effect";
import { MEMBER } from "#apps/registry/testFixtures";
import { updateAppInvocation } from "#public/apps/invocationUpdate";
import { capturedEvent, capturedEventsSettled } from "./capturedEvents";
import {
  ACTION_ID,
  DEFERRED,
  DEFERRED_PUBLICLY,
  FakeInvocationApp,
  InvocationsTestLayer,
  paragraphDocument,
  runActionAs,
  seedChatMessage,
  seedConversation,
  seedInvocationApp,
  writingTransaction,
} from "./testFixtures";

const InvocationIdSchema = Schema.Struct({ invocationId: Schema.String });

const deliveredContext = Effect.flatMap(FakeInvocationApp, ({ calls }) => Ref.get(calls)).pipe(
  Effect.map((calls) => calls.at(-1)?.data),
);

describe("RunAppMessageAction", () => {
  it.effect(
    "sends the chat around an unfiled message and answers with an inline reply from the app",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const fake = yield* FakeInvocationApp;

        const { appId, installId } = yield* seedInvocationApp("conversation");
        const before = yield* seedChatMessage({ text: "Payments look slow" });
        const target = yield* seedChatMessage({ text: "Checkout is down" });
        const after = yield* seedChatMessage({ text: "Rolling back now" });

        yield* Ref.set(
          fake.reply,
          Effect.succeed({
            visibility: "public",
            content: paragraphDocument("Filed ENG-42"),
            notice: { tone: "success", text: "Issue created" },
          }),
        );

        const { invocationId, outcome } = yield* runActionAs(MEMBER, {
          installId,
          actionId: ACTION_ID,
          target: { kind: "comment", id: target },
        });
        const invocation = yield* db.appInvocation.findUniqueOrThrow({
          where: { id: invocationId },
        });
        const reply = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
          where: { id: invocation.resultCommentId ?? "" },
          select: { replyToMessageId: true, teamId: true, author: { select: { kind: true } } },
        });
        const invitations = yield* db.appEventSubscription.findMany({
          where: { installId },
          select: { teamId: true },
        });
        const answerCommit = yield* writingTransaction({
          table: "AppInvocation",
          id: invocationId,
        });
        const replyWrite = yield* writingTransaction({
          table: "TeamMessageBoardPostComment",
          id: invocation.resultCommentId ?? "",
        });

        expect(outcome).toEqual({
          status: "completed",
          notice: { tone: "success", text: "Issue created" },
          replyId: invocation.resultCommentId,
        });
        expect(replyWrite).toBe(answerCommit);
        expect(invocation).toMatchObject({
          kind: "MessageAction",
          name: ACTION_ID,
          context: "Conversation",
          targetCommentId: target,
          visibility: "Public",
          notice: { tone: "success", text: "Issue created" },
          expiresAt: expect.any(Date),
        });
        expect(reply).toEqual({
          replyToMessageId: target,
          teamId: ALL_HANDS_TEAM_ID,
          author: { kind: "app" },
        });
        expect(invitations).toEqual([{ teamId: ALL_HANDS_TEAM_ID }]);
        expect(yield* deliveredContext).toMatchObject({
          id: ACTION_ID,
          message: { id: target, conversationId: null, text: "Checkout is down" },
          surface: { kind: "circle", circleId: ALL_HANDS_TEAM_ID, conversationId: null },
          context: {
            level: "conversation",
            message: { id: target, text: "Checkout is down" },
            surrounding: [
              { id: before, text: "Payments look slow" },
              { id: after, text: "Rolling back now" },
            ],
          },
        });
        expect(yield* capturedEvent("app_message_action_run")).toMatchObject([
          {
            properties: {
              app_id: appId,
              action_id: ACTION_ID,
              host: "chat_message",
              context: "conversation",
              visibility: "public",
              result: "reply",
              has_notice: true,
            },
          },
        ]);
      }).pipe(Effect.provide(InvocationsTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "sends the conversation for a filed message and the reply chain at thread level",
    () =>
      Effect.gen(function* () {
        const postId = yield* seedConversation();
        const filed = yield* seedChatMessage({ postId, text: "Rolled back to v41" });
        const answer = yield* seedChatMessage({
          postId,
          text: "Confirmed healthy",
          replyToMessageId: filed,
        });
        const conversationApp = yield* seedInvocationApp("conversation");
        const threadApp = yield* seedInvocationApp("thread");

        yield* runActionAs(MEMBER, {
          installId: conversationApp.installId,
          actionId: ACTION_ID,
          target: { kind: "comment", id: filed },
        });

        const conversation = yield* deliveredContext;

        yield* runActionAs(MEMBER, {
          installId: threadApp.installId,
          actionId: ACTION_ID,
          target: { kind: "comment", id: answer },
        });

        const thread = yield* deliveredContext;

        expect(conversation).toMatchObject({
          message: { id: filed, conversationId: postId },
          context: {
            level: "conversation",
            conversation: {
              id: postId,
              messages: [
                { id: filed, text: "Rolled back to v41" },
                { id: answer, text: "Confirmed healthy" },
              ],
            },
          },
        });
        expect(thread).toMatchObject({
          context: {
            level: "thread",
            thread: [
              { id: filed, text: "Rolled back to v41" },
              { id: answer, text: "Confirmed healthy" },
            ],
          },
        });
      }).pipe(Effect.provide(InvocationsTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "never sends the app a message that is still uploading, at any context level",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const postId = yield* seedConversation();
        const filed = yield* seedChatMessage({ postId, text: "Rolled back to v41" });
        const stagedReply = yield* db.teamMessageBoardPostComment.create({
          data: {
            postId,
            teamId: ALL_HANDS_TEAM_ID,
            authorId: FABIA_MEMBER_ID,
            content: paragraphDocument("Screenshot incoming"),
            filing: "explicit",
            replyToMessageId: filed,
            uploadStaged: true,
            stagedUploads: [],
          },
          select: { id: true },
        });
        const dm = yield* db.memberChatMessage.create({
          data: {
            content: paragraphDocument("Can you file this?"),
            fromMemberId: BRUNO_MEMBER_ID,
            toMemberId: FABIA_MEMBER_ID,
          },
          select: { id: true, createdAt: true },
        });
        const stagedDm = yield* db.memberChatMessage.create({
          data: {
            content: paragraphDocument("Logs incoming"),
            fromMemberId: FABIA_MEMBER_ID,
            toMemberId: BRUNO_MEMBER_ID,
            createdAt: new Date(dm.createdAt.getTime() + 1000),
            uploadStaged: true,
            stagedUploads: [],
          },
          select: { id: true },
        });
        const conversationApp = yield* seedInvocationApp("conversation");
        const threadApp = yield* seedInvocationApp("thread");
        const dmApp = yield* seedInvocationApp("conversation");

        yield* runActionAs(MEMBER, {
          installId: conversationApp.installId,
          actionId: ACTION_ID,
          target: { kind: "comment", id: filed },
        });

        const conversation = JSON.stringify(yield* deliveredContext);

        yield* runActionAs(MEMBER, {
          installId: threadApp.installId,
          actionId: ACTION_ID,
          target: { kind: "comment", id: filed },
        });

        const thread = JSON.stringify(yield* deliveredContext);

        yield* runActionAs(MEMBER, {
          installId: dmApp.installId,
          actionId: ACTION_ID,
          target: { kind: "message", id: dm.id },
        });

        const surrounding = JSON.stringify(yield* deliveredContext);

        expect(conversation).toContain(filed);
        expect(conversation).not.toContain(stagedReply.id);
        expect(thread).toContain(filed);
        expect(thread).not.toContain(stagedReply.id);
        expect(surrounding).toContain(dm.id);
        expect(surrounding).not.toContain(stagedDm.id);
      }).pipe(Effect.provide(InvocationsTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "answers a DM message action with the app's message in that DM",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const fake = yield* FakeInvocationApp;

        const { installId } = yield* seedInvocationApp();
        const dm = yield* db.memberChatMessage.create({
          data: {
            content: paragraphDocument("Can you file this?"),
            fromMemberId: BRUNO_MEMBER_ID,
            toMemberId: FABIA_MEMBER_ID,
          },
          select: { id: true },
        });

        yield* Ref.set(
          fake.reply,
          Effect.succeed({ visibility: "public", content: paragraphDocument("Filed ENG-43") }),
        );

        const { invocationId } = yield* runActionAs(MEMBER, {
          installId,
          actionId: ACTION_ID,
          target: { kind: "message", id: dm.id },
        });
        const invocation = yield* db.appInvocation.findUniqueOrThrow({
          where: { id: invocationId },
        });
        const posted = yield* db.memberChatMessage.findUniqueOrThrow({
          where: { id: invocation.resultMessageId ?? "" },
          select: { kind: true, fromMemberId: true, toMemberId: true, replyToMessageId: true },
        });

        expect(invocation).toMatchObject({
          partnerMemberId: BRUNO_MEMBER_ID,
          targetMessageId: dm.id,
        });
        expect(posted).toEqual({
          kind: "system",
          fromMemberId: FABIA_MEMBER_ID,
          toMemberId: BRUNO_MEMBER_ID,
          replyToMessageId: dm.id,
        });
        expect(yield* deliveredContext).toMatchObject({
          message: { id: dm.id, conversationId: null },
          surface: { kind: "dm", partnerMemberId: BRUNO_MEMBER_ID },
        });
      }).pipe(Effect.provide(InvocationsTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "stores the visibility a message action defers with, in circle chat and in a DM",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const fake = yield* FakeInvocationApp;

        const { installId } = yield* seedInvocationApp();
        const target = yield* seedChatMessage({ text: "Checkout is down" });
        const dm = yield* db.memberChatMessage.create({
          data: {
            content: paragraphDocument("Can you file this?"),
            fromMemberId: BRUNO_MEMBER_ID,
            toMemberId: FABIA_MEMBER_ID,
          },
          select: { id: true },
        });

        yield* Ref.set(fake.reply, Effect.succeed(DEFERRED));

        const inCircle = yield* runActionAs(MEMBER, {
          installId,
          actionId: ACTION_ID,
          target: { kind: "comment", id: target },
        });

        yield* Ref.set(fake.reply, Effect.succeed(DEFERRED_PUBLICLY));

        const inDm = yield* runActionAs(MEMBER, {
          installId,
          actionId: ACTION_ID,
          target: { kind: "message", id: dm.id },
        });
        const loaded = (invocationId: string) =>
          db.appInvocation.findUniqueOrThrow({ where: { id: invocationId } });

        expect(inCircle).not.toHaveProperty("outcome");
        expect(yield* loaded(inCircle.invocationId)).toMatchObject({
          status: "Deferred",
          visibility: "Private",
          teamId: ALL_HANDS_TEAM_ID,
          privateContent: null,
          notice: null,
          expiresAt: expect.any(Date),
        });
        expect(yield* loaded(inDm.invocationId)).toMatchObject({
          status: "Deferred",
          visibility: "Public",
          partnerMemberId: BRUNO_MEMBER_ID,
          privateContent: null,
          notice: null,
        });
        expect(yield* capturedEvent("app_message_action_run")).toMatchObject([
          { properties: { visibility: "deferred", deferred_visibility: "private" } },
          { properties: { visibility: "deferred", deferred_visibility: "public" } },
        ]);
      }).pipe(Effect.provide(InvocationsTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "rejects unreadable messages and undeclared actions, and fails offline apps",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const fake = yield* FakeInvocationApp;

        const { installId } = yield* seedInvocationApp();
        const postId = yield* seedConversation();
        const hidden = yield* db.teamMessageBoardPost.create({
          data: {
            title: paragraphDocument("Private"),
            content: paragraphDocument("Not for Fabia"),
            teamId: BRUNO_TEAM_ID,
            authorId: FABIA_MEMBER_ID,
          },
          select: { id: true },
        });

        const unreadable = yield* runActionAs(MEMBER, {
          installId,
          actionId: ACTION_ID,
          target: { kind: "post", id: hidden.id },
        }).pipe(Effect.exit);
        const undeclared = yield* runActionAs(MEMBER, {
          installId,
          actionId: "delete-everything",
          target: { kind: "post", id: postId },
        }).pipe(Effect.exit);

        yield* Ref.set(fake.reply, Effect.fail(new AppDevServerOfflineError({ installId })));

        const offline = yield* runActionAs(MEMBER, {
          installId,
          actionId: ACTION_ID,
          target: { kind: "post", id: postId },
        });

        expect(unreadable).toStrictEqual(
          Exit.fail(new AppInvocationRejectedError({ reason: "missing" })),
        );
        expect(undeclared).toStrictEqual(
          Exit.fail(new AppInvocationRejectedError({ reason: "unavailable" })),
        );
        expect(offline.outcome).toEqual({ status: "failed", reason: "unavailable" });
        expect(yield* Ref.get(fake.calls)).toHaveLength(1);
        expect(yield* capturedEvent("app_message_action_failed")).toMatchObject([
          { properties: { action_id: ACTION_ID, reason: "dev_server_offline" } },
        ]);
      }).pipe(Effect.provide(InvocationsTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "places an action's answer after its caller went away",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const fake = yield* FakeInvocationApp;

        const { installId } = yield* seedInvocationApp();
        const target = yield* seedChatMessage({ text: "Checkout is down" });
        const delivered = yield* Deferred.make<void>();
        const answered = yield* Deferred.make<void>();

        yield* Ref.set(
          fake.reply,
          Deferred.succeed(delivered, undefined).pipe(
            Effect.zipRight(Deferred.await(answered)),
            Effect.as({ visibility: "public", content: paragraphDocument("Filed ENG-43") }),
          ),
        );

        const caller = yield* Effect.fork(
          runActionAs(MEMBER, {
            installId,
            actionId: ACTION_ID,
            target: { kind: "comment", id: target },
          }),
        );

        yield* Deferred.await(delivered);
        yield* Fiber.interrupt(caller);
        yield* Deferred.succeed(answered, undefined);

        const runs = yield* capturedEventsSettled("app_message_action_run");
        const { invocationId } = yield* Schema.decodeUnknown(InvocationIdSchema)(
          yield* deliveredContext,
        );
        const invocation = yield* db.appInvocation.findUniqueOrThrow({
          where: { id: invocationId },
        });
        const reply = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
          where: { id: invocation.resultCommentId ?? "" },
          select: { replyToMessageId: true },
        });

        expect(invocation).toMatchObject({ status: "Answered", visibility: "Public" });
        expect(reply).toEqual({ replyToMessageId: target });
        expect(runs).toMatchObject([
          { properties: { action_id: ACTION_ID, visibility: "public", result: "reply" } },
        ]);
      }).pipe(Effect.provide(InvocationsTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "records a streamed action's run when it answers and its stream end at the final update",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const fake = yield* FakeInvocationApp;

        const { appId, installId } = yield* seedInvocationApp();
        const target = yield* seedChatMessage({ text: "Checkout is down" });

        yield* Ref.set(
          fake.reply,
          Effect.succeed({
            visibility: "public",
            content: paragraphDocument("Filing an issue"),
            streaming: true,
          }),
        );

        const { invocationId, outcome } = yield* runActionAs(MEMBER, {
          installId,
          actionId: ACTION_ID,
          target: { kind: "comment", id: target },
        });
        const { interactionToken } = yield* Schema.decodeUnknown(
          Schema.Struct({ interactionToken: Schema.String }),
        )((yield* deliveredContext) ?? {});
        const runEvents = yield* capturedEvent("app_message_action_run");

        yield* updateAppInvocation({
          principal: {
            kind: "install",
            installId,
            appId,
            workspaceId: REINTERSECT_ORG_ID,
            scopes: ["replies:write"],
          },
          payload: {
            interactionToken,
            answer: {
              visibility: "public",
              content: paragraphDocument("Filed ENG-42"),
              notice: { tone: "success", text: "Issue created" },
            },
            final: true,
          },
        });

        const invocation = yield* db.appInvocation.findUniqueOrThrow({
          where: { id: invocationId },
        });

        expect(outcome).toMatchObject({ status: "completed", replyId: invocation.resultCommentId });
        expect(runEvents).toMatchObject([
          {
            properties: {
              app_id: appId,
              action_id: ACTION_ID,
              host: "chat_message",
              context: "message",
              visibility: "public",
              result: "reply",
              has_notice: false,
              streamed: true,
            },
          },
        ]);
        expect(yield* capturedEvent("app_message_action_run")).toHaveLength(1);
        expect(yield* capturedEvent("app_message_action_stream_ended")).toMatchObject([
          {
            properties: {
              app_id: appId,
              action_id: ACTION_ID,
              host: "chat_message",
              context: "message",
              reason: "final",
              update_count: 1,
            },
          },
        ]);
      }).pipe(Effect.provide(InvocationsTestLayer)),
    { timeout: 60_000 },
  );
});
