import type { TranscriptPart } from "@reintersect/database/agentTranscript";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import {
  foldAssistantTranscript,
  summarizeTranscript,
} from "@reintersect/database/agentTranscript";
import { deterministicUlid } from "@reintersect/database/ulid";
import { Array, Clock, Duration, Effect, Order } from "effect";
import { seedCuid } from "./ids";
import {
  launchpadVersionFields,
  PROMISE_SOURCE,
  seedCallAttendees,
  seedDmSources,
  seedMoveThread,
} from "./sources";

export const SEED_ACTIVITY_IDS = {
  missedCall: seedCuid("seedact-call-missed"),
  scheduledCall: seedCuid("seedact-call-scheduled"),
  promise: seedCuid("seedact-promise-due"),
  moveRequest: seedCuid("seedact-move-request"),
  approvalChat: seedCuid("seedact-agent-approval"),
  approval: seedCuid("seedact-approval"),
  finishedChat: seedCuid("seedact-agent-finished"),
  finishedMessage: seedCuid("seedact-agent-finished-a1"),
  app: seedCuid("seedact-app"),
  appVersion: seedCuid("seedact-app-version"),
  publishRequest: seedCuid("seedact-publish-request"),
};

const HOUR = Duration.toMillis(Duration.hours(1));

const DAY = Duration.toMillis(Duration.days(1));

const [pairA, pairB] = Array.sort([FABIA_MEMBER_ID, AUSTIN_MEMBER_ID], Order.string);

const ensureCalls = Effect.fn("seed.activity.calls")(function* (now: number) {
  const db = yield* PrismaService;

  yield* db.call.upsert({
    where: { id: SEED_ACTIVITY_IDS.missedCall },
    create: {
      id: SEED_ACTIVITY_IDS.missedCall,
      organizationId: REINTERSECT_ORG_ID,
      createdById: FABIA_MEMBER_ID,
      dmMemberAId: pairA,
      dmMemberBId: pairB,
      shareToken: "seedact-share-missed",
      roomName: "seedact-room-missed",
      status: "ended",
      createdAt: new Date(now - 3 * HOUR),
      startedAt: new Date(now - 3 * HOUR),
      endedAt: new Date(now - 3 * HOUR + 60_000),
    },
    update: {},
  });
  yield* db.call.upsert({
    where: { id: SEED_ACTIVITY_IDS.scheduledCall },
    create: {
      id: SEED_ACTIVITY_IDS.scheduledCall,
      organizationId: REINTERSECT_ORG_ID,
      createdById: FABIA_MEMBER_ID,
      teamId: ALL_HANDS_TEAM_ID,
      postId: ALL_HANDS_DISCUSSION_POST_ID,
      title: "Launch readiness check-in",
      shareToken: "seedact-share-scheduled",
      roomName: "seedact-room-scheduled",
      status: "scheduled",
      scheduledFor: new Date(now + 2 * HOUR),
    },
    update: { scheduledFor: new Date(now + 2 * HOUR) },
  });
  yield* seedCallAttendees({ callId: SEED_ACTIVITY_IDS.scheduledCall, now });
});

const promiseDueAtFor = (now: number) => Math.floor(now / HOUR) * HOUR - HOUR;

const ensureDmExtras = Effect.fn("seed.activity.dmExtras")(function* (now: number) {
  const db = yield* PrismaService;

  yield* seedDmSources({
    missedCallId: SEED_ACTIVITY_IDS.missedCall,
    missedAt: now - 3 * HOUR + 60_000,
    now,
  });
  yield* db.memberPromise.upsert({
    where: { id: SEED_ACTIVITY_IDS.promise },
    create: {
      id: SEED_ACTIVITY_IDS.promise,
      organizationId: REINTERSECT_ORG_ID,
      ownerMemberId: AUSTIN_MEMBER_ID,
      text: "Send Fabia the launch checklist",
      ...PROMISE_SOURCE,
      status: "open",
      dueAt: new Date(promiseDueAtFor(now)),
      confidence: 0.9,
      extractorVersion: "seed",
      counterparts: { create: [{ memberId: FABIA_MEMBER_ID }] },
    },
    update: { ...PROMISE_SOURCE, status: "open", dueAt: new Date(promiseDueAtFor(now)) },
  });
  yield* db.dmMoveRequest.upsert({
    where: { id: SEED_ACTIVITY_IDS.moveRequest },
    create: {
      id: SEED_ACTIVITY_IDS.moveRequest,
      organizationId: REINTERSECT_ORG_ID,
      requesterMemberId: FABIA_MEMBER_ID,
      partnerMemberId: AUSTIN_MEMBER_ID,
      teamId: ALL_HANDS_TEAM_ID,
      messageIds: [],
      title: "Pricing page copy",
      preview: [],
    },
    update: {},
  });
  yield* seedMoveThread({
    moveRequestId: SEED_ACTIVITY_IDS.moveRequest,
    teamId: ALL_HANDS_TEAM_ID,
    now,
  });
});

interface AgentChatOptions {
  readonly id: string;
  readonly title: string;
  readonly at: number;
}

const ensureAgentChat = Effect.fn("seed.activity.agentChat")(function* ({
  id,
  title,
  at,
}: AgentChatOptions) {
  const db = yield* PrismaService;

  yield* db.memberAgentConversation.upsert({
    where: { id },
    create: {
      id,
      memberId: AUSTIN_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      conversationType: "claudeCode",
      title,
      lastRespondedAt: new Date(at),
    },
    update: {},
  });
});

const FINISHED_PARTS = [
  {
    type: "tool-TaskComplete",
    toolCallId: "seedact-outcome",
    state: "output-available",
    input: { summary: "Renamed the Boards tab and updated the onboarding copy." },
  },
] as unknown as ReadonlyArray<TranscriptPart>;

const ensureAgentChats = Effect.fn("seed.activity.agentChats")(function* (now: number) {
  const db = yield* PrismaService;

  yield* ensureAgentChat({
    id: SEED_ACTIVITY_IDS.approvalChat,
    title: "Close the stale Linear tickets",
    at: now - 20 * 60_000,
  });
  yield* db.agentToolApproval.upsert({
    where: { id: SEED_ACTIVITY_IDS.approval },
    create: {
      id: SEED_ACTIVITY_IDS.approval,
      conversationId: SEED_ACTIVITY_IDS.approvalChat,
      toolCallId: "seedact-approval-call",
      memberId: AUSTIN_MEMBER_ID,
      toolName: "CloseTicket",
      argumentsDigest: "seedact-digest",
      expiresAt: new Date(now + DAY),
      createdAt: new Date(now - 20 * 60_000),
    },
    update: { status: "Pending", expiresAt: new Date(now + DAY), decidedAt: null },
  });

  yield* ensureAgentChat({
    id: SEED_ACTIVITY_IDS.finishedChat,
    title: "Rename the Boards tab",
    at: now - 2 * HOUR,
  });

  const eventId = deterministicUlid(now - 2 * HOUR, SEED_ACTIVITY_IDS.finishedMessage);
  const existing = yield* db.memberAgentConversationEvent.findFirst({
    where: { assistantMessageId: SEED_ACTIVITY_IDS.finishedMessage },
    select: { id: true },
  });

  yield* db.memberAgentConversationAssistantMessage.upsert({
    where: { id: SEED_ACTIVITY_IDS.finishedMessage },
    create: {
      id: SEED_ACTIVITY_IDS.finishedMessage,
      conversationId: SEED_ACTIVITY_IDS.finishedChat,
      triggeredById: AUSTIN_MEMBER_ID,
      message: { id: SEED_ACTIVITY_IDS.finishedMessage, role: "assistant", parts: [] },
      transcriptSummary: summarizeTranscript({
        fold: foldAssistantTranscript(FINISHED_PARTS),
      }) as never,
      completedAt: new Date(now - 2 * HOUR),
    },
    update: {},
  });

  if (existing !== null) return existing.id;

  yield* db.memberAgentConversationEvent.create({
    data: {
      id: eventId,
      conversationId: SEED_ACTIVITY_IDS.finishedChat,
      sortPath: eventId,
      assistantMessageId: SEED_ACTIVITY_IDS.finishedMessage,
    },
  });

  return eventId;
});

const ensurePublishRequest = Effect.fn("seed.activity.publishRequest")(function* () {
  const db = yield* PrismaService;

  const version = yield* launchpadVersionFields;

  yield* db.app.upsert({
    where: { id: SEED_ACTIVITY_IDS.app },
    create: {
      id: SEED_ACTIVITY_IDS.app,
      slug: "seedact-launchpad",
      name: "Launchpad",
      organizationId: REINTERSECT_ORG_ID,
      ownerMemberId: FABIA_MEMBER_ID,
      hosting: "Hosted",
      clientId: "rac_seedact_launchpad",
    },
    update: {},
  });
  yield* db.appVersion.upsert({
    where: { id: SEED_ACTIVITY_IDS.appVersion },
    create: {
      id: SEED_ACTIVITY_IDS.appVersion,
      appId: SEED_ACTIVITY_IDS.app,
      number: 2,
      ...version,
      createdVia: "Member",
    },
    update: version,
  });
  yield* db.appPublishRequest.upsert({
    where: { id: SEED_ACTIVITY_IDS.publishRequest },
    create: {
      id: SEED_ACTIVITY_IDS.publishRequest,
      appId: SEED_ACTIVITY_IDS.app,
      versionId: SEED_ACTIVITY_IDS.appVersion,
      organizationId: REINTERSECT_ORG_ID,
      requestedByMemberId: FABIA_MEMBER_ID,
    },
    update: {},
  });
});

export const ensureActivityFixtures = Effect.fn("seed.activity.fixtures")(function* () {
  const now = yield* Clock.currentTimeMillis;

  yield* ensureCalls(now);
  yield* ensureDmExtras(now);
  const finishedEventId = yield* ensureAgentChats(now);
  yield* ensurePublishRequest();

  return { promiseDueAt: promiseDueAtFor(now), finishedEventId };
});
