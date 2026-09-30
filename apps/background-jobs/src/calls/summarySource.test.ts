import { describe, expect, it } from "@effect/vitest";
import { prepareCallSummaryInput } from "@reintersect/calls";
import { PrismaService } from "@reintersect/database";
import { Effect } from "effect";
import { CallTestLayer, seedCall } from "./callTestFixtures";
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
});
