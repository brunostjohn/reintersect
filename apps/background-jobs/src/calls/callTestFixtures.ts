import type { CallProcessingStatus, CallStatus } from "@reintersect/database/generatedClient";
import { PrismaService } from "@reintersect/database";
import { RedisTestLayer } from "@reintersect/effect/test/redis";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  createAllDbsLayer,
  FABIA_MEMBER_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Array, Effect, Layer } from "effect";
import { SearchSyncScheduler } from "#services/searchSync";
import { CallSchedulingTestLayer } from "#testFixtures/callScheduling";
import { MemorySchedulingNoop } from "#testFixtures/memoryScheduling";
import { NotificationsTestLayer } from "#testFixtures/notifications";

export const CallTestLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  RedisTestLayer,
  CallSchedulingTestLayer,
  NotificationsTestLayer,
  MemorySchedulingNoop,
  Layer.succeed(SearchSyncScheduler, {
    scheduleAgentConversationMessagesSync: () => Effect.void,
    schedulePostSync: () => Effect.void,
    schedulePostDecisionSync: () => Effect.void,
    scheduleMemorySync: () => Effect.void,
    scheduleMemoriesSync: () => Effect.void,
    scheduleAssetSync: () => Effect.void,
    scheduleCallTranscriptSync: () => Effect.void,
    scheduleLinkSync: () => Effect.void,
  }),
);

const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

export interface SeedCallOptions {
  readonly callId: string;
  readonly status?: CallStatus;
  readonly processingStatus?: CallProcessingStatus;
  readonly transcriptVersion?: number;
}

export const seedCall = Effect.fn("test.seedCall")(function* ({
  callId,
  status = "ended",
  processingStatus = "transcribing",
  transcriptVersion = 0,
}: SeedCallOptions) {
  const db = yield* PrismaService;

  const postId = `${callId}-post`;
  const startedAt = new Date("2026-09-22T10:00:00.000Z");

  yield* db.teamMessageBoardPost.create({
    data: {
      id: postId,
      authorId: BRUNO_MEMBER_ID,
      teamId: ALL_HANDS_TEAM_ID,
      title: doc("Search rewrite ship date"),
      content: doc("We need to agree the ship date for the search rewrite."),
    },
  });
  yield* db.call.create({
    data: {
      id: callId,
      organizationId: REINTERSECT_ORG_ID,
      teamId: ALL_HANDS_TEAM_ID,
      postId,
      createdById: BRUNO_MEMBER_ID,
      status,
      processingStatus,
      transcriptVersion,
      shareToken: `${callId}-share`,
      roomName: `call_${callId}`,
      startedAt,
      endedAt: new Date("2026-09-22T10:10:00.000Z"),
      durationSeconds: 600,
      participants: {
        create: [
          {
            id: `${callId}-member`,
            kind: "member",
            identity: `member:${BRUNO_MEMBER_ID}`,
            memberId: BRUNO_MEMBER_ID,
            firstJoinedAt: startedAt,
          },
          {
            id: `${callId}-fabia`,
            kind: "member",
            identity: `member:${FABIA_MEMBER_ID}`,
            memberId: FABIA_MEMBER_ID,
            firstJoinedAt: new Date("2026-09-22T10:00:30.000Z"),
          },
          {
            id: `${callId}-guest`,
            kind: "guest",
            identity: `guest:${callId}-guest`,
            guestName: "Greta Guest",
            firstJoinedAt: new Date("2026-09-22T10:01:00.000Z"),
          },
        ],
      },
    },
  });
});

export interface SeedListenSessionOptions {
  readonly callId: string;
  readonly runId?: string;
  readonly startedAt: Date;
  readonly endedAt?: Date | null;
  readonly pausedMs?: number;
}

export const seedListenSession = Effect.fn("test.seedListenSession")(function* ({
  callId,
  startedAt,
  runId = `${callId}-run-${startedAt.getTime()}`,
  endedAt = null,
  pausedMs = 0,
}: SeedListenSessionOptions) {
  const db = yield* PrismaService;

  return yield* db.callListenSession.create({
    data: { callId, runId, startedAt, endedAt, pausedMs },
  });
});

export interface SeedSegmentLine {
  readonly startMs: number;
  readonly endMs: number;
  readonly text: string;
}

export interface SeedSegmentsOptions {
  readonly callId: string;
  readonly listenSessionId: string;
  readonly transcriptVersion: number;
  readonly participantId: string;
  readonly trackSid: string;
  readonly lines: readonly SeedSegmentLine[];
}

export const seedSegments = Effect.fn("test.seedSegments")(function* ({
  callId,
  listenSessionId,
  transcriptVersion,
  participantId,
  trackSid,
  lines,
}: SeedSegmentsOptions) {
  const db = yield* PrismaService;

  const existing = yield* db.callTranscriptSegment.count({
    where: { callId, transcriptVersion },
  });

  yield* db.callTranscriptSegment.createMany({
    data: Array.map(lines, (line, index) => ({
      callId,
      listenSessionId,
      transcriptVersion,
      participantId,
      trackSid,
      seq: existing + index,
      startMs: line.startMs,
      endMs: line.endMs,
      text: line.text,
      wordCount: line.text.split(/\s+/).filter(Boolean).length,
    })),
  });
  yield* db.callListenSession.update({
    where: { id: listenSessionId },
    data: { segmentCount: { increment: lines.length } },
  });
});
