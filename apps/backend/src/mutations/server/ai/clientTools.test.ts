import type { TranscriptPart } from "@reintersect/database/agentTranscript";
import { expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { transcriptItemId, transcriptRows } from "@reintersect/database/agentTranscript";
import {
  toPrismaSegmentCreate,
  transcriptMessageData,
} from "@reintersect/database/agentTranscript/prisma";
import { createUlid } from "@reintersect/database/ulid";
import { NotificationKeys } from "@reintersect/effect/schema";
import { PosthogTest } from "@reintersect/effect/test";
import { Effect } from "effect";
import { createServerTestLayer, MockConfigProvider, runMutator } from "#__test__/index";
import { aiClientToolServerMutators } from "./clientTools.ts";

it.effect(
  "cleans notifications on repeated rejection without duplicating the resolution event",
  Effect.fn(
    function* () {
      const db = yield* PrismaService;
      const jobs = yield* BackgroundJobsTest;
      const posthog = yield* PosthogTest;

      const conversationId = createId();
      const messageId = createId();
      const eventId = createUlid(Date.now());
      const message = {
        id: messageId,
        parts: [
          {
            type: "tool-createConnection",
            toolCallId: "call-1",
            state: "input-available",
            input: { toolkitSlug: "gmail", purpose: "read inbox" },
          },
        ] as unknown[] as TranscriptPart[],
      };
      const rows = transcriptRows({
        conversationId,
        parentEvent: { id: eventId, sortPath: eventId },
        message,
        settled: true,
      });

      yield* db.memberAgentConversation.create({
        data: {
          id: conversationId,
          memberId: BRUNO_MEMBER_ID,
          organizationId: REINTERSECT_ORG_ID,
          title: "Pending tool",
          conversationType: "codex",
        },
      });
      yield* db.memberAgentConversationAssistantMessage.create({
        data: {
          id: messageId,
          conversationId,
          ...transcriptMessageData({ message, rows, seededAt: new Date() }),
        },
      });
      yield* db.memberAgentConversationEvent.create({
        data: { id: eventId, conversationId, sortPath: eventId, assistantMessageId: messageId },
      });
      yield* db.memberAgentConversationAssistantSegment.createMany({
        data: rows.segments.map(toPrismaSegmentCreate),
      });
      yield* db.memberAgentConversationEvent.createMany({ data: rows.events });
      yield* db.memberAgentConversationAssistantItem.createMany({ data: rows.items });
      yield* db.memberAgentConversationAssistantItemDetail.createMany({ data: rows.details });

      const options = {
        args: {
          conversationId,
          messageId,
          toolCallId: "call-1",
          toolName: "createConnection" as const,
        },
        ctx: { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID },
      };

      yield* runMutator(aiClientToolServerMutators.rejectClientTool, options);
      yield* runMutator(aiClientToolServerMutators.rejectClientTool, options);

      const scheduled = yield* jobs.getScheduledJobs;
      const captured = yield* posthog.getCapturedEvents;

      expect(scheduled.filter(({ jobId }) => jobId === "remove-notifications")).toEqual([
        expect.objectContaining({
          payload: { deleteKey: NotificationKeys.agentConversation(conversationId) },
        }),
        expect.objectContaining({
          payload: { deleteKey: NotificationKeys.agentConversation(conversationId) },
        }),
      ]);
      expect(captured.filter(({ event }) => event === "agent_client_tool_resolved")).toEqual([
        expect.objectContaining({
          properties: expect.objectContaining({ resolution: "rejected", agent_kind: "codex" }),
        }),
      ]);

      const detail = yield* db.memberAgentConversationAssistantItemDetail.findUniqueOrThrow({
        where: { itemId: transcriptItemId(messageId, 0) },
      });

      expect(detail.part).toMatchObject({
        state: "output-available",
        output: { toolkitSlug: "gmail", outcome: "cancelled" },
      });
    },
    Effect.provide(createServerTestLayer({ seed: true })),
    Effect.withConfigProvider(MockConfigProvider),
  ),
);
