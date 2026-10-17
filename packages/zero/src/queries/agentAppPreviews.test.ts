import type { TranscriptPart } from "@reintersect/database/agentTranscript";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BRUNO_MEMBER_ID, FABIA_MEMBER_ID, PrismaService } from "@reintersect/database";
import { transcriptRows } from "@reintersect/database/agentTranscript";
import { toPrismaSegmentCreate } from "@reintersect/database/agentTranscript/prisma";
import { deterministicUlid } from "@reintersect/database/ulid";
import { Array, Effect } from "effect";
import {
  at,
  brunoContext,
  createAllDbsLayer,
  fabiaContext,
  grantMemberShare,
  runZQL,
  seedConversation,
} from "#__test__/index";
import { agentAppPreviewQueries } from "#queries/agentAppPreviews";

const parts = (...values: unknown[]) => values as TranscriptPart[];

const previewPart = (toolCallId: string, versionNumber: number) => ({
  type: "tool-ShowAppPreview",
  toolCallId,
  state: "output-available",
  input: { appId: "app-standup", versionId: `version-${versionNumber}` },
  output: {
    status: "ready",
    appId: "app-standup",
    appName: "Standup Poll",
    versionId: `version-${versionNumber}`,
    versionNumber,
    playgroundUrl: `https://app.reintersect.com/dev/app-standup?version=version-${versionNumber}`,
    environmentUrl: "https://app.reintersect.com/settings/developer/apps/app-standup/environment",
  },
});

const BUILD_TURN = parts(
  { type: "step-start", startedAt: 1000 },
  { type: "tool-TryAppPreview", toolCallId: "try-1", state: "input-available", input: {} },
  previewPart("preview-1", 1),
  { type: "text", state: "done", text: "Here it is." },
);

const REBUILD_TURN = parts({ type: "step-start", startedAt: 5000 }, previewPart("preview-2", 2), {
  type: "text",
  state: "done",
  text: "Fixed the title.",
});

interface SeedAssistantTurnOptions {
  conversationId: string;
  minute: number;
  parts: readonly TranscriptPart[];
}

const seedAssistantTurn = Effect.fn("test.seedAppBuilderTurn")(function* ({
  conversationId,
  minute,
  parts: messageParts,
}: SeedAssistantTurnOptions) {
  const db = yield* PrismaService;
  const id = createId();
  const messageId = createId();
  const sortPath = deterministicUlid(at(minute).getTime(), id);
  const rows = transcriptRows({
    conversationId,
    parentEvent: { id, sortPath },
    message: { id: messageId, parts: messageParts },
    settled: true,
  });

  yield* db.memberAgentConversationAssistantMessage.create({
    data: {
      id: messageId,
      conversationId,
      message: { id: messageId, role: "assistant", parts: [] },
      ...rows.message,
    },
  });
  yield* db.memberAgentConversationEvent.create({
    data: { id, conversationId, sortPath, assistantMessageId: messageId },
  });
  yield* db.memberAgentConversationAssistantSegment.createMany({
    data: Array.map(rows.segments, toPrismaSegmentCreate),
  });
  yield* db.memberAgentConversationEvent.createMany({ data: rows.events });
  yield* db.memberAgentConversationAssistantItem.createMany({ data: rows.items });

  return messageId;
});

const previewsFor = (conversationId: string, ctx: typeof brunoContext) =>
  runZQL(agentAppPreviewQueries.forConversation.fn({ args: { conversationId }, ctx }));

describe("agentAppPreviews.forConversation", () => {
  it.effect(
    "returns only the conversation's app previews with their chain segment",
    () =>
      Effect.gen(function* () {
        const conversationId = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(0),
        });
        const otherConversationId = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(0),
        });
        const first = yield* seedAssistantTurn({ conversationId, minute: 1, parts: BUILD_TURN });
        const second = yield* seedAssistantTurn({ conversationId, minute: 2, parts: REBUILD_TURN });

        yield* seedAssistantTurn({
          conversationId: otherConversationId,
          minute: 1,
          parts: BUILD_TURN,
        });

        const rows = yield* previewsFor(conversationId, brunoContext);

        expect(Array.map(rows, ({ type }) => type)).toStrictEqual([
          "tool-ShowAppPreview",
          "tool-ShowAppPreview",
        ]);
        expect(new Set(Array.map(rows, ({ assistantMessageId }) => assistantMessageId))).toEqual(
          new Set([first, second]),
        );
        expect(Array.every(rows, ({ segment }) => segment?.kind === "chain")).toBe(true);
        expect(Array.map(rows, ({ toolCallId }) => toolCallId).sort()).toStrictEqual([
          "preview-1",
          "preview-2",
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "serves a member grantee but nobody the conversation isn't shared with",
    () =>
      Effect.gen(function* () {
        const conversationId = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(0),
        });

        yield* seedAssistantTurn({ conversationId, minute: 1, parts: BUILD_TURN });

        const outsider = yield* previewsFor(conversationId, fabiaContext);

        yield* grantMemberShare({ conversationId, memberId: FABIA_MEMBER_ID, permission: "read" });

        const grantee = yield* previewsFor(conversationId, fabiaContext);

        expect(outsider).toStrictEqual([]);
        expect(grantee).toHaveLength(1);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});
