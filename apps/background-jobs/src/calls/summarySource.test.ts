import { describe, expect, it } from "@effect/vitest";
import { prepareCallSummaryInput } from "@reintersect/calls";
import { PrismaService } from "@reintersect/database";
import { AUSTIN_MEMBER_ID } from "@reintersect/zero/test";
import { Effect } from "effect";
import { CallTestLayer, seedCall, seedListenSession, seedSegments } from "./callTestFixtures";
import {
  BROKEN_CHAT_BODY,
  EMPTY_CHAT_BODY,
  MENTION_LINK_CHAT_BODY,
  MENTION_LINK_CHAT_TEXT,
} from "./chatTextFixtures";
import { buildCallSummaryInput } from "./summaryInput";
import { loadCallSummarySource } from "./summarySource";

const CALL_ID = "summary-source-chat";

const TIMELINE_ORIGIN_MS = Date.parse("2026-09-22T10:00:00.000Z");

const LIVE_CALL_ID = "summary-source-live-items";

const LIVE_ITEM_BASE = {
  callId: LIVE_CALL_ID,
  quote: "said on the call",
  speakerParticipantId: `${LIVE_CALL_ID}-member`,
  transcriptVersion: 0,
  atMs: 1000,
};

describe("loadCallSummarySource", () => {
  it.effect(
    "gives the prompt readable chat text, skipping a message it cannot read",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedCall({ callId: CALL_ID, processingStatus: "summarizing" });
        yield* db.call.update({
          where: { id: CALL_ID },
          data: { timelineOriginMs: BigInt(TIMELINE_ORIGIN_MS) },
        });
        yield* db.callChatMessage.createMany({
          data: [
            {
              callId: CALL_ID,
              participantId: `${CALL_ID}-guest`,
              body: MENTION_LINK_CHAT_BODY,
              createdAt: new Date(TIMELINE_ORIGIN_MS + 65_000),
            },
            {
              callId: CALL_ID,
              participantId: `${CALL_ID}-guest`,
              body: EMPTY_CHAT_BODY,
              createdAt: new Date(TIMELINE_ORIGIN_MS + 70_000),
            },
            {
              callId: CALL_ID,
              participantId: `${CALL_ID}-guest`,
              body: BROKEN_CHAT_BODY,
              createdAt: new Date(TIMELINE_ORIGIN_MS + 75_000),
            },
          ],
        });

        const source = yield* loadCallSummarySource({ callId: CALL_ID, transcriptVersion: 0 });
        const { prompt } = prepareCallSummaryInput(buildCallSummaryInput(source));

        expect(source.chat.map(({ text }) => text)).toEqual([MENTION_LINK_CHAT_TEXT]);
        expect(prompt).toContain(`[1:05] Greta Guest: ${MENTION_LINK_CHAT_TEXT}`);
        expect(prompt).not.toContain('"type":"doc"');
        expect(prompt).not.toContain('"mention"');
        expect(prompt).not.toContain(BROKEN_CHAT_BODY);
        expect(prompt).toContain(`Workspace: ${source.workspaceName}`);
        expect(prompt).not.toContain("Circle:");
        expect(prompt).not.toContain("Conversation:");
      }).pipe(Effect.provide(CallTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "gives the prompt the heard and struck live items of this transcript with owner handles and addressee first names",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedCall({ callId: LIVE_CALL_ID, processingStatus: "summarizing" });

        const session = yield* seedListenSession({
          callId: LIVE_CALL_ID,
          startedAt: new Date(TIMELINE_ORIGIN_MS),
        });

        yield* seedSegments({
          callId: LIVE_CALL_ID,
          listenSessionId: session.id,
          transcriptVersion: 0,
          participantId: `${LIVE_CALL_ID}-member`,
          trackSid: "track-bruno",
          lines: [
            { startMs: 1000, endMs: 2000, text: "Let us look at the deck." },
            { startMs: 3000, endMs: 4000, text: "Fabia will send the deck tomorrow." },
            { startMs: 5000, endMs: 6000, text: "Can someone pull the churn numbers?" },
            { startMs: 7000, endMs: 8000, text: "Leave a note for Austin to try calls." },
          ],
        });
        yield* db.callLiveItem.createMany({
          data: [
            {
              ...LIVE_ITEM_BASE,
              id: `${LIVE_CALL_ID}_note_3`,
              kind: "note",
              text: "Try the calls feature",
              segmentSeq: 3,
              addresseeMemberId: AUSTIN_MEMBER_ID,
            },
            {
              ...LIVE_ITEM_BASE,
              id: `${LIVE_CALL_ID}_action_1`,
              kind: "action",
              text: "Send the deck tomorrow",
              segmentSeq: 1,
              ownerParticipantId: `${LIVE_CALL_ID}-fabia`,
              reassignedById: AUSTIN_MEMBER_ID,
            },
            {
              ...LIVE_ITEM_BASE,
              id: `${LIVE_CALL_ID}_ask_2`,
              kind: "ask",
              status: "dismissed",
              text: "Pull the churn numbers",
              segmentSeq: 2,
            },
            {
              ...LIVE_ITEM_BASE,
              id: `${LIVE_CALL_ID}_agreement_0`,
              kind: "agreement",
              text: "Heard in another transcript",
              segmentSeq: 0,
              transcriptVersion: 1,
            },
          ],
        });

        const source = yield* loadCallSummarySource({
          callId: LIVE_CALL_ID,
          transcriptVersion: 0,
        });
        const { prompt } = prepareCallSummaryInput(buildCallSummaryInput(source));

        expect(source.liveItems).toEqual([
          {
            kind: "action",
            seq: 1,
            ownerParticipantId: `${LIVE_CALL_ID}-fabia`,
            ownerSetOnCall: true,
            struck: false,
            addresseeName: null,
            text: "Send the deck tomorrow",
          },
          {
            kind: "ask",
            seq: 2,
            ownerParticipantId: null,
            ownerSetOnCall: false,
            struck: true,
            addresseeName: null,
            text: "Pull the churn numbers",
          },
          {
            kind: "note",
            seq: 3,
            ownerParticipantId: null,
            ownerSetOnCall: false,
            struck: false,
            addresseeName: "Austin",
            text: "Try the calls feature",
          },
        ]);
        expect(prompt).toContain(
          [
            "<heard_live>",
            "- [s1] action owner=m2 (set by a person on the call): Send the deck tomorrow",
            "- [s3] note for Austin: Try the calls feature",
            "</heard_live>",
            "",
            "<struck_live>",
            "- [s2] ask owner=none: Pull the churn numbers",
            "</struck_live>",
          ].join("\n"),
        );
        expect(prompt).not.toContain("Powers");
        expect(prompt).not.toContain("Heard in another transcript");
      }).pipe(Effect.provide(CallTestLayer)),
    { timeout: 60_000 },
  );
});
