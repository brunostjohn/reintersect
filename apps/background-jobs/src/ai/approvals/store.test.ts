import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { AnalyticsTestLayer, RedisTestLayer } from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Layer } from "effect";
import { recordNotificationSignals } from "#activity/notificationSignals";
import { needsAttentionSignals } from "#activity/signals/agentRequests";
import { expireToolApproval, openToolApproval } from "./store";

const TestLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  AnalyticsTestLayer,
  RedisTestLayer,
);

describe("tool approval expiry", () => {
  it.effect(
    "ends the approval's Activity request when it expires",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const conversationId = createId();
        const turn = {
          conversationId,
          user: { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID },
          agentKind: "claudeCode" as const,
        };

        yield* db.memberAgentConversation.create({
          data: {
            id: conversationId,
            memberId: BRUNO_MEMBER_ID,
            organizationId: REINTERSECT_ORG_ID,
            conversationType: "claudeCode",
            title: "Close the stale tickets",
          },
        });

        const { approval } = yield* openToolApproval({
          turn,
          toolCallId: "call-1",
          toolName: "CloseTicket",
          input: {},
          summary: {
            appName: "Linear",
            toolTitle: "Close ticket",
            summary: "Close REI-1",
            arguments: [],
            destructive: false,
          },
        });

        yield* recordNotificationSignals(
          yield* needsAttentionSignals({
            payload: { conversationId, approvalId: approval.id },
            context: {},
            memberIds: [BRUNO_MEMBER_ID],
          }),
        );

        const row = db.activityItem.findFirstOrThrow({
          where: { memberId: BRUNO_MEMBER_ID, subjectId: conversationId },
          select: { hasOpenRequest: true },
        });
        const asking = yield* row;

        yield* expireToolApproval({ turn, approval, endedBy: "timeout" });

        expect(asking.hasOpenRequest).toBe(true);
        expect(yield* row).toMatchObject({ hasOpenRequest: false });
      }).pipe(Effect.provide(TestLayer)),
    { timeout: 60_000 },
  );
});
