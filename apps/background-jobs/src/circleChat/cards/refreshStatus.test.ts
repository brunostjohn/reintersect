import type { ConversationStatusEvent } from "#circleChat/status/schema";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { RULES_VERSION } from "@reintersect/chat-structuring/rules";
import { QUIET_AFTER } from "@reintersect/chat-structuring/status";
import { ALL_HANDS_TEAM_ID, PrismaService } from "@reintersect/database";
import { PosthogTest } from "@reintersect/effect/test";
import {
  circleChatClientMutators,
  commentReactionClientMutators,
} from "@reintersect/zero/mutations";
import { BRUNO_CTX, FABIA_CTX, runMutator } from "@reintersect/zero/test";
import { Array, Duration, Effect, TestClock } from "effect";
import { runCardRefresh } from "#circleChat/cards/refresh";
import { cardTestLayer, fileIntoNewConversation, sendAt } from "#circleChat/cards/testFixtures";
import { sweepQuietConversations } from "#circleChat/jobs/quiet";
import { applyStatusEvent } from "#circleChat/status/event";
import { MemoryFeatureGateOverride } from "#memory/flag";

const MINUTE = 60_000;

const DISCUSSING = {
  statusId: "discussing",
  waitingOn: [],
  waitingOnRoom: false,
  evidenceMessageIds: [],
  confidence: 0.7,
  relayed: [],
};

const answers =
  (status: unknown) =>
  (task: string): unknown => {
    if (task === "status") return status;
    if (task === "settled") return { proposals: [] };
    if (task === "line") return { line: "Fabia is adding the PDF export", show: true };

    return { title: "Export formats" };
  };

const refreshAt = Effect.fn("test.refreshAt")(function* (postId: string, atMs: number) {
  yield* TestClock.setTime(atMs);

  return yield* runCardRefresh({ teamId: ALL_HANDS_TEAM_ID, postId, requestKey: createId() });
});

interface EventAtOptions {
  readonly postId: string;
  readonly event: ConversationStatusEvent;
  readonly atMs: number;
}

const eventAt = Effect.fn("test.eventAt")(function* ({ postId, event, atMs }: EventAtOptions) {
  yield* TestClock.setTime(atMs);
  yield* applyStatusEvent({
    teamId: ALL_HANDS_TEAM_ID,
    postId,
    requestKey: createId(),
    event,
    atMs,
  });
});

const sweepAt = Effect.fn("test.sweepAt")(function* (atMs: number) {
  yield* TestClock.setTime(atMs);
  yield* sweepQuietConversations(atMs);
});

const cardOf = Effect.fn("test.cardOf")(function* (postId: string) {
  const db = yield* PrismaService;

  return yield* db.conversationCard.findUniqueOrThrow({
    where: { id: postId },
    select: {
      phase: true,
      phaseSource: true,
      agreedStatement: true,
      members: { where: { waitingOn: true }, select: { memberId: true } },
    },
  });
});

const run = <A, E, R>(effect: Effect.Effect<A, E, R>, status: unknown = DISCUSSING) =>
  effect.pipe(
    Effect.locally(MemoryFeatureGateOverride, true),
    Effect.provide(cardTestLayer(answers(status))),
  );

const waitingOnFabia = (questionId: string) => ({
  statusId: "waiting",
  waitingOn: [FABIA_CTX.memberId],
  waitingOnRoom: false,
  evidenceMessageIds: [questionId],
  confidence: 0.8,
  relayed: [],
});

interface AskFabiaOptions {
  readonly questionId: string;
  readonly startMs: number;
}

const askFabia = Effect.fn("test.askFabia")(function* ({ questionId, startMs }: AskFabiaOptions) {
  const copy = yield* sendAt({
    ctx: FABIA_CTX,
    text: "the copy for the export page is up",
    createdAt: startMs,
  });
  const postId = yield* fileIntoNewConversation([copy]);

  yield* sendAt({
    ctx: BRUNO_CTX,
    id: questionId,
    text: "can you also add the PDF option?",
    createdAt: startMs + MINUTE,
    postId,
    replyToMessageId: copy,
  });
  yield* refreshAt(postId, startMs + 2 * MINUTE);

  expect(yield* cardOf(postId)).toMatchObject({
    phase: "waiting",
    members: [{ memberId: FABIA_CTX.memberId }],
  });

  return postId;
});

describe("a question to the room", () => {
  it.effect(
    "waits for an answer with nobody named, cites the question, and clears when someone answers",
    () =>
      run(
        Effect.gen(function* () {
          const db = yield* PrismaService;
          const posthog = yield* PosthogTest;

          const startMs = Date.now();
          const failing = yield* sendAt({
            ctx: FABIA_CTX,
            text: "the CSV export keeps failing on big workspaces",
            createdAt: startMs,
          });
          const postId = yield* fileIntoNewConversation([failing]);
          const question = yield* sendAt({
            ctx: BRUNO_CTX,
            text: "anyone know how to fix this?",
            createdAt: startMs + MINUTE,
            postId,
          });
          yield* refreshAt(postId, startMs + 2 * MINUTE);

          expect(yield* cardOf(postId)).toMatchObject({
            phase: "waiting",
            phaseSource: "machine",
            members: [],
          });
          expect(
            yield* db.conversationStatusChange.findMany({
              where: { postId, toPhase: "waiting" },
              select: {
                whyMessageId: true,
                waitingOnMemberIds: true,
                waitingOnRoom: true,
                cause: true,
                cardTask: true,
                rulesVersion: true,
              },
            }),
          ).toEqual([
            {
              whyMessageId: question,
              waitingOnMemberIds: [],
              waitingOnRoom: true,
              cause: "rules",
              cardTask: null,
              rulesVersion: RULES_VERSION,
            },
          ]);
          expect(
            Array.filter(
              Array.map(
                Array.filter(
                  yield* posthog.getCapturedEvents,
                  ({ event }) => event === "circle_chat_status_changed",
                ),
                ({ properties }) => properties,
              ),
              (properties) => properties?.conversation_id === postId,
            ),
          ).toMatchObject([{ to_phase: "waiting", cause: "rules", waiting_on_room: true }]);

          yield* sendAt({
            ctx: FABIA_CTX,
            text: "the worker runs out of memory, I'm raising the limit",
            createdAt: startMs + 3 * MINUTE,
            postId,
          });
          yield* refreshAt(postId, startMs + 4 * MINUTE);

          expect(yield* cardOf(postId)).toMatchObject({ phase: "discussing", members: [] });
        }),
      ),
    { timeout: 60_000 },
  );
});

describe("card refresh feeds new messages to the status machine", () => {
  it.effect(
    "reopens a machine-set Done on a question, waits on the person asked and clears on their reply",
    () =>
      run(
        Effect.gen(function* () {
          const startMs = Date.now();
          const shipped = yield* sendAt({
            ctx: FABIA_CTX,
            text: "the CSV export is merged",
            createdAt: startMs,
          });
          const postId = yield* fileIntoNewConversation([shipped]);
          const issueEvent = (state: "in_progress" | "done"): ConversationStatusEvent => ({
            _tag: "Linear",
            reference: "linear:REI-42",
            state,
          });

          yield* eventAt({ postId, event: issueEvent("in_progress"), atMs: startMs + MINUTE });
          yield* eventAt({ postId, event: issueEvent("done"), atMs: startMs + 2 * MINUTE });

          expect((yield* cardOf(postId)).phase).toBe("done");

          yield* sendAt({
            ctx: BRUNO_CTX,
            text: "can you also add the PDF option?",
            createdAt: startMs + 3 * MINUTE,
            postId,
            replyToMessageId: shipped,
          });
          yield* refreshAt(postId, startMs + 4 * MINUTE);

          expect(yield* cardOf(postId)).toMatchObject({
            phase: "waiting",
            phaseSource: "machine",
            members: [{ memberId: FABIA_CTX.memberId }],
          });

          yield* sendAt({
            ctx: FABIA_CTX,
            text: "yes, adding it now",
            createdAt: startMs + 5 * MINUTE,
            postId,
          });
          yield* refreshAt(postId, startMs + 6 * MINUTE);

          expect(yield* cardOf(postId)).toMatchObject({ phase: "discussing", members: [] });
        }),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "wakes a Quiet conversation on any message, even when the status task has no answer, and keeps the why message in the evidence",
    () =>
      run(
        Effect.gen(function* () {
          const startMs = Date.now();
          const first = yield* sendAt({
            ctx: FABIA_CTX,
            text: "the CSV export is merged",
            createdAt: startMs,
          });
          const postId = yield* fileIntoNewConversation([first]);
          const idleMs = startMs + Duration.toMillis(Duration.days(6));

          yield* TestClock.setTime(idleMs);
          yield* sweepQuietConversations(idleMs);

          expect((yield* cardOf(postId)).phase).toBe("quiet");

          const wake = yield* sendAt({
            ctx: BRUNO_CTX,
            text: "picking this back up",
            createdAt: idleMs + MINUTE,
            postId,
          });
          yield* refreshAt(postId, idleMs + 2 * MINUTE);

          const db = yield* PrismaService;

          expect((yield* cardOf(postId)).phase).toBe("discussing");
          expect(
            yield* db.conversationStatusChange.findMany({
              where: { postId, toPhase: "discussing" },
              select: { why: true, whyMessageId: true, evidenceMessageIds: true },
            }),
          ).toEqual([{ why: null, whyMessageId: wake, evidenceMessageIds: [wake] }]);
        }),
        { nonsense: true },
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "wakes a Quiet conversation to Agreed on a call's agreed item, and the quiet sweep counts the call as activity",
    () =>
      run(
        Effect.gen(function* () {
          const startMs = Date.now();
          const first = yield* sendAt({
            ctx: FABIA_CTX,
            text: "should we ship the exports on friday",
            createdAt: startMs,
          });
          const postId = yield* fileIntoNewConversation([first]);
          const idleMs = startMs + Duration.toMillis(Duration.days(6));
          const callAtMs = idleMs + MINUTE;

          yield* sweepAt(idleMs);

          expect((yield* cardOf(postId)).phase).toBe("quiet");

          yield* eventAt({
            postId,
            event: {
              _tag: "CallAgreedItem",
              callId: "call-1",
              itemId: "item-1",
              statement: "Ship the exports on Friday",
            },
            atMs: callAtMs,
          });
          yield* sweepAt(callAtMs + MINUTE);

          expect(yield* cardOf(postId)).toMatchObject({
            phase: "agreed",
            agreedStatement: "Ship the exports on Friday",
          });

          yield* sweepAt(callAtMs + Duration.toMillis(QUIET_AFTER) + MINUTE);

          expect((yield* cardOf(postId)).phase).toBe("quiet");
        }),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "records a call's agreed item on an Agreed conversation as a new agreement the quiet sweep counts",
    () =>
      run(
        Effect.gen(function* () {
          const db = yield* PrismaService;

          const startMs = Date.now();
          const first = yield* sendAt({
            ctx: FABIA_CTX,
            text: "should we ship the exports on friday",
            createdAt: startMs,
          });
          const postId = yield* fileIntoNewConversation([first]);
          const agreedOnCall = (itemId: string, statement: string): ConversationStatusEvent => ({
            _tag: "CallAgreedItem",
            callId: `call-${itemId}`,
            itemId,
            statement,
          });

          yield* eventAt({
            postId,
            event: agreedOnCall("item-1", "Ship the exports on Friday"),
            atMs: startMs + MINUTE,
          });
          yield* eventAt({
            postId,
            event: agreedOnCall("item-2", "Ship the exports on Monday instead"),
            atMs: startMs + Duration.toMillis(Duration.days(4)),
          });
          yield* sweepAt(startMs + Duration.toMillis(Duration.days(6)));

          expect(yield* cardOf(postId)).toMatchObject({
            phase: "agreed",
            agreedStatement: "Ship the exports on Monday instead",
          });
          expect(
            yield* db.conversationStatusChange.findMany({
              where: { postId, cause: "call_agreed" },
              orderBy: { evidenceAt: "asc" },
              select: { fromPhase: true, toPhase: true },
            }),
          ).toMatchObject([{ toPhase: "agreed" }, { fromPhase: "agreed", toPhase: "agreed" }]);
        }),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "lets only messages newer than a person-set status move it",
    () =>
      run(
        Effect.gen(function* () {
          const startMs = Date.now();
          const first = yield* sendAt({
            ctx: FABIA_CTX,
            text: "the CSV export is merged",
            createdAt: startMs - 3 * MINUTE,
          });
          const postId = yield* fileIntoNewConversation([first]);

          yield* sendAt({
            ctx: BRUNO_CTX,
            text: "can you also add the PDF option?",
            createdAt: startMs - MINUTE,
            postId,
            replyToMessageId: first,
          });
          yield* runMutator(circleChatClientMutators.setStatus, {
            args: {
              teamId: ALL_HANDS_TEAM_ID,
              postId,
              phase: "done",
              changeId: createId(),
              correctionId: createId(),
            },
            ctx: BRUNO_CTX,
          });
          yield* refreshAt(postId, startMs + 3 * MINUTE);

          expect(yield* cardOf(postId)).toMatchObject({ phase: "done", phaseSource: "person" });

          yield* sendAt({
            ctx: BRUNO_CTX,
            text: "and could you add an XLSX option?",
            createdAt: startMs + 4 * MINUTE,
            postId,
            replyToMessageId: first,
          });
          yield* refreshAt(postId, startMs + 5 * MINUTE);

          expect(yield* cardOf(postId)).toMatchObject({
            phase: "waiting",
            phaseSource: "machine",
            members: [{ memberId: FABIA_CTX.memberId }],
          });
        }),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps a call's Agreed through a thank-you",
    () =>
      run(
        Effect.gen(function* () {
          const startMs = Date.now();
          const first = yield* sendAt({
            ctx: FABIA_CTX,
            text: "should we ship the exports on friday",
            createdAt: startMs,
          });
          const postId = yield* fileIntoNewConversation([first]);

          yield* eventAt({
            postId,
            event: {
              _tag: "CallAgreedItem",
              callId: "call-1",
              itemId: "item-1",
              statement: "Ship the exports on Friday",
            },
            atMs: startMs + MINUTE,
          });

          expect(yield* cardOf(postId)).toMatchObject({
            phase: "agreed",
            agreedStatement: "Ship the exports on Friday",
          });

          yield* sendAt({
            ctx: BRUNO_CTX,
            text: "great, thanks all",
            createdAt: startMs + 2 * MINUTE,
            postId,
          });
          yield* refreshAt(postId, startMs + 3 * MINUTE);

          expect(yield* cardOf(postId)).toMatchObject({
            phase: "agreed",
            agreedStatement: "Ship the exports on Friday",
          });
        }),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "waits on Fabia after a call's Agreed and goes back to Agreed once she answers",
    () =>
      run(
        Effect.gen(function* () {
          const startMs = Date.now();
          const first = yield* sendAt({
            ctx: FABIA_CTX,
            text: "should we ship the exports on friday",
            createdAt: startMs,
          });
          const postId = yield* fileIntoNewConversation([first]);

          yield* eventAt({
            postId,
            event: {
              _tag: "CallAgreedItem",
              callId: "call-1",
              itemId: "item-1",
              statement: "Ship the exports on Friday",
            },
            atMs: startMs + MINUTE,
          });
          yield* sendAt({
            ctx: BRUNO_CTX,
            text: "can you send the release notes first?",
            createdAt: startMs + 2 * MINUTE,
            postId,
            replyToMessageId: first,
          });
          yield* refreshAt(postId, startMs + 3 * MINUTE);

          expect(yield* cardOf(postId)).toMatchObject({
            phase: "waiting",
            agreedStatement: "Ship the exports on Friday",
            members: [{ memberId: FABIA_CTX.memberId }],
          });

          yield* sendAt({
            ctx: FABIA_CTX,
            text: "sent them this morning",
            createdAt: startMs + 4 * MINUTE,
            postId,
          });
          yield* refreshAt(postId, startMs + 5 * MINUTE);

          expect(yield* cardOf(postId)).toMatchObject({
            phase: "agreed",
            agreedStatement: "Ship the exports on Friday",
            members: [],
          });
        }),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "forgets an agreement once the conversation reached Done, so an answered question goes to Discussing",
    () =>
      run(
        Effect.gen(function* () {
          const startMs = Date.now();
          const first = yield* sendAt({
            ctx: FABIA_CTX,
            text: "should we ship the exports on friday",
            createdAt: startMs,
          });
          const postId = yield* fileIntoNewConversation([first]);
          const runEvent = (state: "started" | "succeeded"): ConversationStatusEvent => ({
            _tag: "Run",
            runId: "run-export",
            state,
          });

          yield* eventAt({
            postId,
            event: {
              _tag: "CallAgreedItem",
              callId: "call-1",
              itemId: "item-1",
              statement: "Ship the exports on Friday",
            },
            atMs: startMs + MINUTE,
          });
          yield* eventAt({ postId, event: runEvent("started"), atMs: startMs + 2 * MINUTE });
          yield* eventAt({ postId, event: runEvent("succeeded"), atMs: startMs + 3 * MINUTE });
          yield* sendAt({
            ctx: BRUNO_CTX,
            text: "can you also add the PDF option?",
            createdAt: startMs + 4 * MINUTE,
            postId,
            replyToMessageId: first,
          });
          yield* refreshAt(postId, startMs + 5 * MINUTE);

          expect(yield* cardOf(postId)).toMatchObject({ phase: "waiting" });

          yield* sendAt({
            ctx: FABIA_CTX,
            text: "yes, adding it now",
            createdAt: startMs + 6 * MINUTE,
            postId,
          });
          yield* refreshAt(postId, startMs + 7 * MINUTE);

          expect(yield* cardOf(postId)).toMatchObject({ phase: "discussing", members: [] });
        }),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "clears Waiting on Fabia once she reacts to the question, though the status task still reads her as waited on",
    () => {
      const questionId = createId();

      return run(
        Effect.gen(function* () {
          const startMs = Date.now();
          const postId = yield* askFabia({ questionId, startMs });

          yield* runMutator(commentReactionClientMutators.create, {
            args: {
              emoji: "👍",
              commentId: questionId,
              id: createId(),
              createdAt: startMs + 3 * MINUTE,
            },
            ctx: FABIA_CTX,
          });
          yield* refreshAt(postId, startMs + 4 * MINUTE);

          expect(yield* cardOf(postId)).toMatchObject({ phase: "discussing", members: [] });
        }),
        waitingOnFabia(questionId),
      );
    },
    { timeout: 60_000 },
  );

  it.effect(
    "clears Waiting on Fabia once she replies, though the status task still reads her as waited on",
    () => {
      const questionId = createId();

      return run(
        Effect.gen(function* () {
          const startMs = Date.now();
          const postId = yield* askFabia({ questionId, startMs });

          yield* sendAt({
            ctx: FABIA_CTX,
            text: "on it, adding it now",
            createdAt: startMs + 3 * MINUTE,
            postId,
          });
          yield* refreshAt(postId, startMs + 4 * MINUTE);

          expect(yield* cardOf(postId)).toMatchObject({ phase: "discussing", members: [] });
        }),
        waitingOnFabia(questionId),
      );
    },
    { timeout: 60_000 },
  );
});
