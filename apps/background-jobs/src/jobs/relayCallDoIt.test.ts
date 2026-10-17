import type { TranscriptRowsOptions } from "@reintersect/database/agentTranscript";
import type { CallDoItWire } from "@reintersect/effect/schema/callLive";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaClientService,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { transcriptRows } from "@reintersect/database/agentTranscript";
import {
  insertTranscriptRows,
  transcriptMessageData,
} from "@reintersect/database/agentTranscript/prisma";
import { createUlid } from "@reintersect/database/ulid";
import { appendDoIt, readDoIts } from "@reintersect/effect/calls";
import { LiveKit } from "@reintersect/effect/services";
import { PosthogTest, RedisTestLayer } from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Clock, Effect, Layer, Option, TestClock } from "effect";
import { vi } from "vitest";
import { CALL_DO_IT_SUMMARY_MAX_CHARS, callDoItSummary, RelayCallDoIt } from "#jobs/relayCallDoIt";

const liveKit = vi.hoisted(() => ({ sent: [] as Array<unknown> }));

const testLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  RedisTestLayer,
  Layer.succeed(LiveKit, {
    sendData: (options: unknown) => Effect.sync(() => liveKit.sent.push(options)),
  } as unknown as LiveKit),
);

const ECHO_ID = "echo_request_1";

interface SeedRunOptions {
  readonly status?: "live" | "ended";
  readonly hasError?: boolean;
  readonly text?: string;
  readonly withCall?: boolean;
}

const seedRun = Effect.fn("test.seedRun")(function* ({
  status = "live",
  hasError = false,
  text = "Q2 revenue was 1.2M, up 12% on Q1.",
  withCall = true,
}: SeedRunOptions = {}) {
  const db = yield* PrismaService;
  const client = yield* PrismaClientService;

  const callId = createId();
  const conversationId = createId();
  const assistantMessageId = createId();
  const replyEvent = { id: createId(), sortPath: createUlid(0) };
  const reply = {
    id: assistantMessageId,
    parts: [
      { type: "reasoning", text: "Checking the finance sheet.", state: "done" },
      { type: "text", text },
    ],
  } satisfies TranscriptRowsOptions["message"];
  const rows = transcriptRows({
    conversationId,
    parentEvent: replyEvent,
    message: reply,
    settled: true,
  });

  yield* db.call.create({
    data: {
      id: callId,
      organizationId: REINTERSECT_ORG_ID,
      teamId: ALL_HANDS_TEAM_ID,
      postId: ALL_HANDS_DISCUSSION_POST_ID,
      createdById: BRUNO_MEMBER_ID,
      status,
      startedAt: new Date(0),
      shareToken: `${callId}-share`,
      roomName: `call_${callId}`,
    },
  });
  yield* Effect.forEach([BRUNO_MEMBER_ID, FABIA_MEMBER_ID], (memberId) =>
    db.callParticipant.create({
      data: { callId, kind: "member", identity: `member:${memberId}`, memberId, present: true },
    }),
  );
  yield* db.memberAgentConversation.create({
    data: {
      id: conversationId,
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      purpose: "execute",
      title: "Get the Q2 numbers",
      state: { create: { hasError } },
    },
  });
  yield* db.memberAgentConversationSystemEvent.create({
    data: {
      conversationId,
      actorId: BRUNO_MEMBER_ID,
      kind: "execute",
      data: {
        kind: "execute",
        postId: ALL_HANDS_DISCUSSION_POST_ID,
        ...(withCall && {
          call: { callId, echoId: ECHO_ID, fromMs: 60_000, toMs: 180_000 },
        }),
      },
    },
  });
  yield* db.memberAgentConversationAssistantMessage.create({
    data: {
      id: assistantMessageId,
      conversationId,
      ...transcriptMessageData({ message: reply, rows, seededAt: new Date(0) }),
    },
  });
  yield* db.memberAgentConversationEvent.create({
    data: { ...replyEvent, conversationId, assistantMessageId },
  });
  yield* Effect.promise(() => insertTranscriptRows({ tx: client, rows: [rows] }));

  const running: CallDoItWire = {
    echoId: ECHO_ID,
    memberId: BRUNO_MEMBER_ID,
    name: "Bruno",
    conversationId,
    task: "Get the Q2 numbers",
    state: "running",
    summary: null,
    startedAt: new Date(yield* Clock.currentTimeMillis),
    finishedAt: null,
  };

  yield* appendDoIt({ callId, doIt: running });
  liveKit.sent.length = 0;

  return { callId, conversationId, assistantMessageId };
});

describe("callDoItSummary", () => {
  it("joins the text parts, flattens whitespace and clips", () => {
    const long = "word ".repeat(200);

    expect(
      callDoItSummary([
        { type: "text", text: "Q2 was\n\nup 12%." },
        { type: "text", text: "Source: finance sheet." },
      ]),
    ).toStrictEqual(Option.some("Q2 was up 12%. Source: finance sheet."));
    expect(
      Option.map(callDoItSummary([{ type: "text", text: long }]), (s) => s.length),
    ).toStrictEqual(Option.some(CALL_DO_IT_SUMMARY_MAX_CHARS));
    expect(callDoItSummary([{ type: "text", text: "  " }])).toStrictEqual(Option.none());
    expect(callDoItSummary([])).toStrictEqual(Option.none());
  });
});

describe("RelayCallDoIt", () => {
  it.effect("marks the run done, tells present members, and captures the finish once", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;
      const { callId, conversationId, assistantMessageId } = yield* seedRun();

      yield* TestClock.adjust("42 seconds");
      yield* RelayCallDoIt.run({ conversationId, assistantMessageId }, Option.none());

      const [doIt] = yield* readDoIts(callId);

      expect(doIt).toMatchObject({
        state: "done",
        summary: "Q2 revenue was 1.2M, up 12% on Q1.",
      });
      expect(doIt?.finishedAt).toBeInstanceOf(Date);
      expect(liveKit.sent).toHaveLength(1);
      expect(liveKit.sent[0]).toMatchObject({
        room: `call_${callId}`,
        topic: "call.doit",
        payload: { echoId: ECHO_ID, state: "done" },
      });

      const { destinationIdentities } = liveKit.sent[0] as { destinationIdentities: string[] };

      expect([...destinationIdentities].sort()).toStrictEqual(
        [`member:${BRUNO_MEMBER_ID}`, `member:${FABIA_MEMBER_ID}`].sort(),
      );

      const finished = (yield* posthog.getCapturedEvents).filter(
        ({ event }) => event === "call_do_it_finished",
      );

      expect(finished).toHaveLength(1);
      expect(finished[0]?.properties).toMatchObject({
        $insert_id: `doit-${conversationId}`,
        call_id: callId,
        outcome: "done",
      });
      expect(finished[0]?.properties?.seconds).toBe(42);

      yield* RelayCallDoIt.run({ conversationId, assistantMessageId }, Option.none());

      expect(liveKit.sent).toHaveLength(1);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("marks a run that ended in an error as failed without a summary", () =>
    Effect.gen(function* () {
      const { callId, conversationId, assistantMessageId } = yield* seedRun({ hasError: true });

      yield* RelayCallDoIt.run({ conversationId, assistantMessageId }, Option.none());

      expect(yield* readDoIts(callId)).toMatchObject([{ state: "failed", summary: null }]);
      expect(liveKit.sent[0]).toMatchObject({ payload: { state: "failed", summary: null } });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("does nothing once the call has ended or when the run did not start from a call", () =>
    Effect.gen(function* () {
      const ended = yield* seedRun({ status: "ended" });

      yield* RelayCallDoIt.run(
        { conversationId: ended.conversationId, assistantMessageId: ended.assistantMessageId },
        Option.none(),
      );

      const plain = yield* seedRun({ withCall: false });

      yield* RelayCallDoIt.run(
        { conversationId: plain.conversationId, assistantMessageId: plain.assistantMessageId },
        Option.none(),
      );

      expect(yield* readDoIts(ended.callId)).toMatchObject([{ state: "running" }]);
      expect(yield* readDoIts(plain.callId)).toMatchObject([{ state: "running" }]);
      expect(liveKit.sent).toHaveLength(0);
    }).pipe(Effect.provide(testLayer)),
  );
});
