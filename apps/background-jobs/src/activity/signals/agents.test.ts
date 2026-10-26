import type { TranscriptPart } from "@reintersect/database/agentTranscript";
import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { pendingChoiceMessage, pendingConnectMessage } from "@reintersect/database/agentFixtures";
import {
  foldAssistantTranscript,
  summarizeTranscript,
} from "@reintersect/database/agentTranscript";
import { NotificationKeys } from "@reintersect/effect/schema";
import { CircleChatFlag } from "@reintersect/zero/mutations";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Layer } from "effect";
import { settleActivityForDeleteKeys } from "#activity/deleteKeySettlements";
import { recordNotificationSignals } from "#activity/notificationSignals";
import { conversationSharedSignals } from "./agentNotices";
import { runAttentionSignals, taskOutcomeSignals } from "./agents";
import { integrationReconnectSignals } from "./integrations";

const STREAM_ID = "stream-1";

const FlagOn = Layer.succeed(
  CircleChatFlag,
  CircleChatFlag.of({ isEnabled: () => Effect.succeed(true) }),
);

const withDbs = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  effect.pipe(Effect.provide(Layer.merge(createAllDbsLayer({ seed: true }), FlagOn)));

const summaryOf = (parts: ReadonlyArray<unknown>) =>
  summarizeTranscript({ fold: foldAssistantTranscript(parts as ReadonlyArray<TranscriptPart>) });

const FAILED_PARTS = [
  {
    type: "tool-TaskFailed",
    toolCallId: "outcome-call",
    state: "output-available",
    input: { reason: "The deploy key was rejected." },
  },
];

interface SeedRunOptions {
  readonly parts: ReadonlyArray<unknown>;
  readonly eventId: string;
}

const seedRun = ({ parts, eventId }: SeedRunOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const conversation = yield* db.memberAgentConversation.create({
      data: {
        memberId: FABIA_MEMBER_ID,
        organizationId: REINTERSECT_ORG_ID,
        title: "Deploy",
        conversationType: "claudeCode",
      },
      select: { id: true },
    });
    const message = yield* db.memberAgentConversationAssistantMessage.create({
      data: {
        conversationId: conversation.id,
        triggeredById: FABIA_MEMBER_ID,
        message: { id: "assistant-1", role: "assistant", parts: [] },
        transcriptSummary: summaryOf(parts) as never,
      },
      select: { id: true },
    });

    yield* db.memberAgentConversationEvent.create({
      data: {
        id: eventId,
        conversationId: conversation.id,
        sortPath: eventId,
        assistantMessageId: message.id,
      },
    });

    return { conversationId: conversation.id, messageId: message.id };
  });

const agentRow = (memberId: string, conversationId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.activityItem.findUniqueOrThrow({
      where: { memberId_subjectKey: { memberId, subjectKey: `agentChat:${conversationId}` } },
      select: { hasOpenRequest: true, openRequests: true },
    }),
  );

describe("agent signal builders", () => {
  it.effect(
    "keys a failed run by its stream and asks only the starter to retry",
    () =>
      withDbs(
        Effect.gen(function* () {
          const { conversationId } = yield* seedRun({
            parts: FAILED_PARTS,
            eventId: "01JAGENTRUNFAILEDEVENT0000",
          });
          const signals = yield* taskOutcomeSignals({
            payload: { conversationId, streamId: STREAM_ID },
            context: {},
            memberIds: [FABIA_MEMBER_ID, BRUNO_MEMBER_ID],
          });

          expect(signals).toMatchObject([
            {
              kind: "agent-task-outcome",
              occurrenceKey: `run:${STREAM_ID}:outcome`,
              actorId: null,
              audience: [
                {
                  memberId: FABIA_MEMBER_ID,
                  reason: "agentFailed",
                  tier: "needsYou",
                  request: { identity: `run:${STREAM_ID}`, mode: "exact" },
                },
              ],
            },
            {
              actorId: FABIA_MEMBER_ID,
              audience: [{ memberId: BRUNO_MEMBER_ID, tier: "worthKnowing", request: null }],
            },
          ]);
        }),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "asks each pending tool on a resumed message by its tool call and settles it when the conversation's notifications clear",
    () =>
      withDbs(
        Effect.gen(function* () {
          const eventId = "01JAGENTRUNPENDINGEVENT000";
          const { conversationId, messageId } = yield* seedRun({
            parts: pendingChoiceMessage().parts,
            eventId,
          });
          const signals = yield* runAttentionSignals({
            payload: { conversationId, runEventId: eventId },
            context: {},
            memberIds: [FABIA_MEMBER_ID],
          });
          const deleteKey = NotificationKeys.agentConversation(conversationId);

          yield* recordNotificationSignals(signals, [deleteKey]);
          const asked = yield* agentRow(FABIA_MEMBER_ID, conversationId);

          yield* settleActivityForDeleteKeys([deleteKey]);
          const settled = yield* agentRow(FABIA_MEMBER_ID, conversationId);

          yield* Effect.flatMap(PrismaService, (db) =>
            db.memberAgentConversationAssistantMessage.update({
              where: { id: messageId },
              data: { transcriptSummary: summaryOf(pendingConnectMessage().parts) as never },
            }),
          );
          const resumed = yield* runAttentionSignals({
            payload: { conversationId, runEventId: eventId },
            context: {},
            memberIds: [FABIA_MEMBER_ID],
          });

          yield* recordNotificationSignals(resumed, [deleteKey]);

          const firstIdentity = signals[0]?.audience[0]?.request?.identity;
          const resumedIdentity = resumed[0]?.audience[0]?.request?.identity;

          expect(signals).toMatchObject([
            {
              occurrenceKey: firstIdentity,
              audience: [{ reason: "agentQuestion", verb: "answer", tier: "needsYou" }],
            },
          ]);
          expect(firstIdentity).toMatch(new RegExp(`^toolCall:${messageId}:`));
          expect(asked.hasOpenRequest).toBe(true);
          expect(settled).toMatchObject({ hasOpenRequest: false, openRequests: [] });
          expect(resumed).toMatchObject([
            { occurrenceKey: resumedIdentity, audience: [{ reason: "agentApproval" }] },
          ]);
          expect(resumedIdentity).not.toBe(firstIdentity);
          expect(yield* agentRow(FABIA_MEMBER_ID, conversationId)).toMatchObject({
            hasOpenRequest: true,
            openRequests: [{ identity: resumedIdentity }],
          });
        }),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "marks a shared chat unavailable once the grant is gone and nothing else shares it",
    () =>
      withDbs(
        Effect.gen(function* () {
          const db = yield* PrismaService;

          const { conversationId } = yield* seedRun({
            parts: FAILED_PARTS,
            eventId: "01JAGENTRUNSHAREDEVENT0000",
          });
          const grant = yield* db.sharedMemberToMemberAgentConversation.create({
            data: {
              memberId: BRUNO_MEMBER_ID,
              conversationId,
              permission: "read",
              grantedById: FABIA_MEMBER_ID,
            },
            select: { id: true },
          });
          const signals = yield* conversationSharedSignals({
            payload: { conversationId, memberId: BRUNO_MEMBER_ID },
            context: { actorId: FABIA_MEMBER_ID },
            memberIds: [BRUNO_MEMBER_ID],
          });
          const shareKey = NotificationKeys.agentConversationShare(conversationId, BRUNO_MEMBER_ID);

          yield* recordNotificationSignals(signals, [shareKey]);
          yield* db.sharedMemberToMemberAgentConversation.delete({ where: { id: grant.id } });
          yield* settleActivityForDeleteKeys([shareKey]);

          expect(signals).toMatchObject([
            {
              occurrenceKey: `share:${grant.id}`,
              actorId: FABIA_MEMBER_ID,
              audience: [{ memberId: BRUNO_MEMBER_ID, reason: "agentShared" }],
            },
          ]);
          expect(
            yield* db.activityItem.findUniqueOrThrow({
              where: {
                memberId_subjectKey: {
                  memberId: BRUNO_MEMBER_ID,
                  subjectKey: `agentChat:${conversationId}`,
                },
              },
              select: { unavailableAt: true },
            }),
          ).toMatchObject({ unavailableAt: expect.any(Date) });
        }),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "keys a lost integration by its failure time with one reconnect request, titled by its provider",
    () =>
      withDbs(
        Effect.gen(function* () {
          const db = yield* PrismaService;

          const integration = yield* db.workspaceIntegration.create({
            data: { organizationId: REINTERSECT_ORG_ID, provider: "Linear" },
            select: { id: true },
          });
          const signals = yield* integrationReconnectSignals({
            payload: { integrationId: integration.id, failedAt: 1000 },
            context: {},
            memberIds: [FABIA_MEMBER_ID],
          });

          expect(signals).toMatchObject([
            {
              subject: { kind: "integration", id: integration.id },
              context: { title: "Linear", titleByMachine: false },
              occurrenceKey: `integration:${integration.id}:failed:1000`,
              audience: [
                {
                  reason: "integrationLost",
                  tier: "needsYou",
                  request: { identity: `integration:${integration.id}:1000`, mode: "exact" },
                },
              ],
            },
          ]);
        }),
      ),
    { timeout: 60_000 },
  );
});
