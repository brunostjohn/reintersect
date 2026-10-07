import type { CallSummary } from "@reintersect/calls";
import { describe, expect, it } from "@effect/vitest";
import { CALL_SUMMARY_SCHEMA_VERSION } from "@reintersect/calls";
import { PrismaService } from "@reintersect/database";
import { SLACK_EMULATOR_CONNECT_APP, SlackEmulator } from "@reintersect/effect/test/slackEmulator";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { BRUNO_MEMBER_ID, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Array, Clock, Effect, Option } from "effect";
import {
  connectEmulatedChannel,
  drainConnect,
  EMULATED_FLOW_TIMEOUT,
  EmulatedConnectLayer,
  HOST_TEAM_ID,
} from "./fixtures";
import { startHostConversation } from "./host";

const BOT = SLACK_EMULATOR_CONNECT_APP.botUserId;

const CALL_ID = "emulated-call";

const SHARE_TOKEN = "emulated-call-share";

const SUMMARY: CallSummary = {
  schemaVersion: CALL_SUMMARY_SCHEMA_VERSION,
  headline: "Pricing ships on Thursday",
  overview: { text: "Both teams agreed the pricing page ships on Thursday.", cites: ["s1"] },
  purposes: ["decide"],
  counterpart: null,
  nextSteps: [{ text: "Send the final copy.", owner: "m1", due: "2026-10-09", cites: ["s1"] }],
  topics: [
    {
      title: "Ship date",
      purpose: "decide",
      items: [{ _tag: "agreement", text: "The page ships on Thursday.", cites: ["s1"] }],
    },
  ],
};

const minutesAgo = (minutes: number) =>
  Effect.map(Clock.currentTimeMillis, (now) => new Date(now - minutes * 60_000));

const startCall = (postId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    yield* db.call.create({
      data: {
        id: CALL_ID,
        organizationId: REINTERSECT_ORG_ID,
        teamId: HOST_TEAM_ID,
        postId,
        createdById: BRUNO_MEMBER_ID,
        status: "live",
        startedAt: yield* minutesAgo(45),
        title: "Pricing sync",
        shareToken: SHARE_TOKEN,
        roomName: "call_emulated",
        participants: {
          create: [
            {
              kind: "member",
              identity: `member:${BRUNO_MEMBER_ID}`,
              memberId: BRUNO_MEMBER_ID,
              firstJoinedAt: yield* minutesAgo(45),
            },
            {
              kind: "guest",
              identity: "guest:dana",
              guestName: "Dana",
              firstJoinedAt: yield* minutesAgo(44),
            },
          ],
        },
      },
    });
  });

const endCallWithSummary = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.call.update({
    where: { id: CALL_ID },
    data: {
      status: "ended",
      endedAt: yield* minutesAgo(3),
      durationSeconds: 42 * 60,
      processingStatus: "ready",
      summary: SUMMARY,
      summaryAt: yield* minutesAgo(1),
    },
  });
});

const botThread = (anchor: string) =>
  Effect.flatMap(SlackEmulator, (emulator) =>
    Effect.map(
      emulator.thread(emulator.channels.launch, anchor),
      Array.filter(({ ts, user }) => ts !== anchor && user === BOT),
    ),
  );

describe("Calls from the host circle into the emulator", () => {
  it.live(
    "posts the live call card in the thread, ends it in place and adds the summary",
    () =>
      Effect.gen(function* () {
        const emulator = yield* SlackEmulator;

        yield* connectEmulatedChannel;

        const { postId } = yield* startHostConversation({
          title: "Pricing page",
          content: textDocument("Pricing page review"),
        });

        yield* drainConnect;

        const history = yield* emulator.history(emulator.channels.launch);
        const anchor = Option.getOrThrow(Array.findFirst(history, ({ user }) => user === BOT)).ts;

        yield* startCall(postId);
        yield* drainConnect;

        const [card] = yield* botThread(anchor);

        yield* endCallWithSummary;
        yield* drainConnect;

        const [ended, summary] = yield* botThread(anchor);
        const channelMessages = Array.filter(
          yield* emulator.history(emulator.channels.launch),
          ({ user }) => user === BOT,
        );

        expect(Array.map(channelMessages, ({ ts }) => ts)).toEqual([anchor]);
        expect(card).toMatchObject({
          threadTs: Option.some(anchor),
          replyBroadcast: false,
          edited: false,
        });
        expect(card?.text).toContain("Pricing sync");
        expect(JSON.stringify(card?.blocks)).toContain(`/call/${SHARE_TOKEN}`);
        expect(ended).toMatchObject({ ts: card?.ts, edited: true });
        expect(JSON.stringify(ended?.blocks)).not.toContain(`/call/${SHARE_TOKEN}|`);
        expect(summary).toMatchObject({ threadTs: Option.some(anchor), replyBroadcast: false });
        expect(summary?.text).toContain(SUMMARY.headline);
        expect(JSON.stringify(summary?.blocks)).toContain("The page ships on Thursday.");
        expect(JSON.stringify(summary?.blocks)).toContain(`/call/${CALL_ID}`);
      }).pipe(Effect.provide(EmulatedConnectLayer)),
    EMULATED_FLOW_TIMEOUT,
  );
});
