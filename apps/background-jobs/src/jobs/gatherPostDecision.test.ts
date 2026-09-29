import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { AgentMemory } from "@reintersect/agent-memory";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
} from "@reintersect/database";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { DecisionSourceMaterial } from "@reintersect/effect/services";
import { AiObservabilityTestLayer, AnalyticsTestLayer } from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Layer, Option } from "effect";
import { vi } from "vitest";
import { DecisionPipelineScheduler } from "#services/decisionPipeline";
import { GatherPostDecision } from "./gatherPostDecision";

const WRITTEN_AT = new Date("2200-01-01T00:00:00.000Z");

const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

describe("GatherPostDecision", () => {
  it.effect(
    "leaves agent replies out of the decision material",
    () => {
      const scheduleExtraction = vi.fn((_decisionRunId: string) => Effect.void);
      const layer = Layer.mergeAll(
        createAllDbsLayer({ seed: true }),
        Layer.succeed(AgentMemory, {
          entities: { page: () => Effect.succeed({ entity: "", facts: [] }) },
        } as never),
        Layer.succeed(DecisionPipelineScheduler, {
          scheduleExtraction,
          scheduleComposition: () => Effect.void,
        }),
        Layer.succeed(
          DecisionSourceMaterial,
          DecisionSourceMaterial.make({
            read: () => Effect.die("Unexpected resource material read"),
          }),
        ),
        AiObservabilityTestLayer,
        AnalyticsTestLayer,
      );

      return Effect.gen(function* () {
        const db = yield* PrismaService;
        const runId = createId();
        const memberReplyId = createId();
        const agentReplyId = createId();

        yield* db.actor.upsert({
          where: { id: CIRCLE_AGENT_ACTOR_ID },
          create: { id: CIRCLE_AGENT_ACTOR_ID, kind: "agent" },
          update: {},
        });
        yield* db.teamMessageBoardPostComment.createMany({
          data: [
            {
              id: memberReplyId,
              authorId: FABIA_MEMBER_ID,
              content: doc("Let's keep the original launch plan."),
              createdAt: WRITTEN_AT,
              postId: ALL_HANDS_DISCUSSION_POST_ID,
              updatedAt: WRITTEN_AT,
            },
            {
              id: agentReplyId,
              authorId: CIRCLE_AGENT_ACTOR_ID,
              content: doc("The team agreed to move the launch to Friday."),
              createdAt: WRITTEN_AT,
              postId: ALL_HANDS_DISCUSSION_POST_ID,
              updatedAt: WRITTEN_AT,
            },
          ],
        });
        yield* db.teamMessageBoardPostDecisionRun.create({
          data: {
            id: runId,
            postId: ALL_HANDS_DISCUSSION_POST_ID,
            requestedByMemberId: BRUNO_MEMBER_ID,
          },
        });
        yield* db.teamMessageBoardPost.update({
          where: { id: ALL_HANDS_DISCUSSION_POST_ID },
          data: { latestDecisionRunId: runId },
        });

        yield* GatherPostDecision.run({ decisionRunId: runId, anchorReplyId: null }, Option.none());

        const privateData = yield* db.teamMessageBoardPostDecisionRunPrivate.findUniqueOrThrow({
          where: { runId },
        });
        const messageIds = (
          privateData.conversation as { messages: ReadonlyArray<{ messageId: string }> }
        ).messages.map(({ messageId }) => messageId);

        expect(messageIds).toContain(memberReplyId);
        expect(messageIds).not.toContain(agentReplyId);
        expect(scheduleExtraction).toHaveBeenCalledWith(runId);
      }).pipe(Effect.provide(layer));
    },
    { timeout: 60_000 },
  );
});
