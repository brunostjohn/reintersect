import { expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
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

      yield* db.memberAgentConversation.create({
        data: {
          id: conversationId,
          memberId: BRUNO_MEMBER_ID,
          organizationId: REINTERSECT_ORG_ID,
          title: "Pending tool",
        },
      });
      yield* db.memberAgentConversationAssistantMessage.create({
        data: {
          id: messageId,
          conversationId,
          message: {
            id: messageId,
            role: "assistant",
            parts: [
              {
                type: "tool-createConnection",
                toolCallId: "call-1",
                state: "input-available",
                input: { toolkitSlug: "gmail", purpose: "read inbox" },
              },
            ],
          },
        },
      });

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
      expect(captured.filter(({ event }) => event === "agent_client_tool_resolved")).toHaveLength(
        1,
      );
    },
    Effect.provide(createServerTestLayer({ seed: true })),
    Effect.withConfigProvider(MockConfigProvider),
  ),
);
