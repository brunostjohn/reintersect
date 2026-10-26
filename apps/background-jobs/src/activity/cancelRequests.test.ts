import type { ActivitySignal } from "@reintersect/effect/schema";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect } from "effect";
import { recordNotificationSignals } from "#activity/notificationSignals";
import { contextOfFacts } from "#activity/signals/conversation";
import { EMPTY_ACTIVITY_FACTS } from "#lib/notifications/activityFields";
import { cancelSubjectRequest, loseCircleAgentChatAccess } from "./cancelRequests";

const askedInChat = (conversationId: string): ActivitySignal => ({
  kind: "agent-tool-approval",
  organizationId: REINTERSECT_ORG_ID,
  context: contextOfFacts(EMPTY_ACTIVITY_FACTS),
  subject: { kind: "agentChat", id: conversationId },
  occurrenceKey: `approval:${conversationId}`,
  actorId: FABIA_MEMBER_ID,
  occurredAt: 1000,
  watchingMemberIds: [],
  audience: [
    {
      memberId: BRUNO_MEMBER_ID,
      reason: "agentApproval",
      tier: "needsYou",
      verb: "approve",
      target: null,
      readAt: null,
      repliedAt: null,
      request: { identity: `approval:${conversationId}`, mode: "exact" },
    },
  ],
});

const sharedChat = Effect.gen(function* () {
  const db = yield* PrismaService;

  const conversationId = createId();

  yield* db.memberAgentConversation.create({
    data: {
      id: conversationId,
      memberId: FABIA_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      conversationType: "claudeCode",
      title: "Plan the launch",
      sharedWithCircles: { create: { teamId: ALL_HANDS_TEAM_ID, permission: "read" } },
    },
  });
  yield* recordNotificationSignals([askedInChat(conversationId)]);

  return conversationId;
});

const brunosRow = (conversationId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.activityItem.findFirstOrThrow({
      where: { memberId: BRUNO_MEMBER_ID, subjectId: conversationId },
      select: { hasOpenRequest: true, unavailableAt: true },
    }),
  );

describe("activity request cancellation", () => {
  it.effect(
    "ends a request on its own subject",
    () =>
      Effect.gen(function* () {
        const conversationId = yield* sharedChat;

        yield* cancelSubjectRequest({
          subject: { kind: "agentChat", id: conversationId },
          requestIdentity: `approval:${conversationId}`,
        });

        expect(yield* brunosRow(conversationId)).toMatchObject({ hasOpenRequest: false });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "marks a chat unavailable for the circle's members once the circle share is removed",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const conversationId = yield* sharedChat;

        yield* loseCircleAgentChatAccess({ conversationId, teamId: ALL_HANDS_TEAM_ID });

        const stillShared = yield* brunosRow(conversationId);

        yield* db.sharedCircleToMemberAgentConversation.deleteMany({ where: { conversationId } });
        yield* loseCircleAgentChatAccess({ conversationId, teamId: ALL_HANDS_TEAM_ID });

        expect(stillShared).toMatchObject({ unavailableAt: null, hasOpenRequest: true });
        expect(yield* brunosRow(conversationId)).toMatchObject({
          unavailableAt: expect.any(Date),
          hasOpenRequest: false,
        });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});
