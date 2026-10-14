import type { CallSummary } from "@reintersect/calls";
import type { CallRingOutcome, CallStatus } from "@reintersect/database/generatedClient";
import { createId } from "@paralleldrive/cuid2";
import {
  type BackgroundJobs,
  CallSchedulerLive,
  type CallScheduling,
  CallSideEffectsLive,
  type Notifications,
} from "@reintersect/background-jobs";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { displayNameForParticipant } from "@reintersect/effect/calls";
import { LiveKit } from "@reintersect/effect/services";
import { makeCallQuoteNode } from "@reintersect/tiptap/isomorphic";
import { Array, ConfigProvider, Effect, Layer, Order } from "effect";
import { createServerTestLayer } from "#__test__/index";

export const LIVEKIT_TEST_URL = "wss://livekit.test";

export const FABIA_AUTH = {
  member: {
    id: FABIA_MEMBER_ID,
    role: "member",
    userId: FABIA_USER_ID,
    organizationId: REINTERSECT_ORG_ID,
    createdAt: new Date(0),
  },
  org: { id: REINTERSECT_ORG_ID, name: "Reintersect" },
  user: { id: FABIA_USER_ID, email: "fabia@example.com", firstName: "Fabia", lastName: null },
  session: { userId: FABIA_USER_ID },
};

export const CallsConfigProvider = ConfigProvider.fromMap(
  new Map([
    ["LIVEKIT_URL", LIVEKIT_TEST_URL],
    ["APP_STAGE", "dev"],
  ]),
);

const FAKE_LIVEKIT = {
  ensureRoom: () => Effect.succeed({ sid: "RM_test" }),
  mintToken: () => Effect.succeed("livekit-token"),
  listRooms: () => Effect.succeed([]),
  listParticipants: () => Effect.succeed([]),
  removeParticipant: () => Effect.void,
  deleteRoom: () => Effect.void,
  sendData: () => Effect.void,
};

export interface CallRoutesTestLayerOptions {
  readonly liveKit?: Partial<LiveKit>;
  readonly scheduling?: Layer.Layer<CallScheduling, never, BackgroundJobs | Notifications>;
}

export const callRoutesTestLayer = ({
  liveKit = {},
  scheduling = CallSchedulerLive,
}: CallRoutesTestLayerOptions = {}) =>
  Layer.mergeAll(
    CallSideEffectsLive.pipe(Layer.provideMerge(scheduling)),
    Layer.succeed(LiveKit, { ...FAKE_LIVEKIT, ...liveKit } as unknown as LiveKit),
  ).pipe(Layer.provideMerge(createServerTestLayer({ seed: true })));

export const CallRoutesTestLayer = callRoutesTestLayer();

const titleDocument = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

export interface SeedCallOptions {
  readonly callId: string;
  readonly status: CallStatus;
  readonly postId?: string;
  readonly teamId?: string;
  readonly scheduledFor?: Date | null;
  readonly startedAt?: Date | null;
  readonly presentMemberCount?: number;
}

export const seedCall = Effect.fn("test.seedCall")(function* ({
  callId,
  status,
  postId,
  teamId = ALL_HANDS_TEAM_ID,
  scheduledFor = null,
  startedAt = null,
  presentMemberCount = 0,
}: SeedCallOptions) {
  const db = yield* PrismaService;

  const ownPostId = postId ?? `${callId}-post`;

  yield* db.teamMessageBoardPost.upsert({
    where: { id: ownPostId },
    create: {
      id: ownPostId,
      authorId: BRUNO_MEMBER_ID,
      teamId,
      title: titleDocument("Launch plan"),
      content: titleDocument("Let us agree the launch plan."),
    },
    update: {},
  });

  const call = yield* db.call.create({
    data: {
      id: callId,
      organizationId: REINTERSECT_ORG_ID,
      teamId,
      postId: ownPostId,
      createdById: BRUNO_MEMBER_ID,
      status,
      scheduledFor,
      startedAt,
      presentCount: presentMemberCount,
      presentMemberCount,
      shareToken: `${callId}-share`,
      roomName: `call_${callId}`,
    },
  });

  return { ...call, teamId, postId: ownPostId };
});

export interface SeedDmCallOptions {
  readonly callId: string;
  readonly status: CallStatus;
  readonly callerId: string;
  readonly calleeId: string;
  readonly ringOutcome?: CallRingOutcome | null;
  readonly startedAt?: Date | null;
  readonly presentMemberCount?: number;
}

export const seedDmCall = Effect.fn("test.seedDmCall")(function* ({
  callId,
  status,
  callerId,
  calleeId,
  ringOutcome = null,
  startedAt = null,
  presentMemberCount = 0,
}: SeedDmCallOptions) {
  const db = yield* PrismaService;

  const [dmMemberAId, dmMemberBId] = Array.sort([callerId, calleeId], Order.string);

  return yield* db.call.create({
    data: {
      id: callId,
      organizationId: REINTERSECT_ORG_ID,
      dmMemberAId,
      dmMemberBId,
      ringOutcome,
      createdById: callerId,
      status,
      startedAt,
      presentCount: presentMemberCount,
      presentMemberCount,
      shareToken: `${callId}-share`,
      roomName: `call_${callId}`,
    },
  });
});

const DM_CALL_LINE_ORIGIN_MS = 1_790_000_000_000;

const DM_CALL_LINE_START_MS = 4000;

export const DM_CALL_LINE = "So we agree, no launch before the audit.";

export interface SeedDmCallLineOptions {
  readonly callerId: string;
  readonly calleeId: string;
}

export const seedDmCallLine = Effect.fn("test.seedDmCallLine")(function* ({
  callerId,
  calleeId,
}: SeedDmCallLineOptions) {
  const db = yield* PrismaService;

  const callId = createId();

  yield* seedDmCall({
    callId,
    status: "live",
    callerId,
    calleeId,
    ringOutcome: "answered",
    startedAt: new Date(DM_CALL_LINE_ORIGIN_MS),
    presentMemberCount: 1,
  });
  yield* db.call.update({
    where: { id: callId },
    data: { timelineOriginMs: BigInt(DM_CALL_LINE_ORIGIN_MS) },
  });

  const speaker = yield* db.callParticipant.create({
    data: {
      callId,
      kind: "member",
      identity: `member:${callerId}`,
      memberId: callerId,
      present: true,
    },
    include: {
      member: { select: { user: { select: { name: true, firstName: true, lastName: true } } } },
    },
  });
  const listen = yield* db.callListenSession.create({
    data: { callId, runId: createId(), startedAt: new Date(DM_CALL_LINE_ORIGIN_MS) },
  });

  yield* db.callTranscriptSegment.create({
    data: {
      callId,
      transcriptVersion: 0,
      seq: 0,
      participantId: speaker.id,
      listenSessionId: listen.id,
      trackSid: "TR_mic",
      startMs: DM_CALL_LINE_START_MS,
      endMs: DM_CALL_LINE_START_MS + 3000,
      text: DM_CALL_LINE,
      wordCount: DM_CALL_LINE.split(" ").length,
    },
  });

  const source = {
    kind: "call",
    id: callId,
    postId: null,
    fromSeq: 0,
    toSeq: 0,
    startMs: DM_CALL_LINE_START_MS,
    spokenAt: DM_CALL_LINE_ORIGIN_MS + DM_CALL_LINE_START_MS,
  } as const;
  const speakerName = displayNameForParticipant(speaker);

  return {
    callId,
    source,
    speakerName,
    quote: makeCallQuoteNode({ source, turns: [{ name: speakerName, text: DM_CALL_LINE }] }),
  };
});

export interface SummarizedCallAttendee {
  readonly memberId: string;
  readonly firstJoinedAt: Date;
}

export interface SeedSummarizedCallOptions {
  readonly callId: string;
  readonly postId: string;
  readonly title: string | null;
  readonly endedAt: Date;
  readonly summary: CallSummary;
  readonly attendees: ReadonlyArray<SummarizedCallAttendee>;
}

export const seedSummarizedCall = Effect.fn("test.seedSummarizedCall")(function* ({
  callId,
  postId,
  title,
  endedAt,
  summary,
  attendees,
}: SeedSummarizedCallOptions) {
  const db = yield* PrismaService;

  yield* seedCall({ callId, status: "ended", postId, startedAt: new Date(endedAt.getTime() - 1) });
  yield* db.call.update({
    where: { id: callId },
    data: {
      title,
      endedAt,
      processingStatus: "ready",
      summary,
      summaryAt: endedAt,
      summaryTranscriptVersion: 0,
    },
  });
  yield* Effect.forEach(attendees, ({ memberId, firstJoinedAt }) =>
    db.callParticipant.create({
      data: {
        callId,
        kind: "member",
        identity: `member:${memberId}`,
        memberId,
        firstJoinedAt,
      },
    }),
  );
});

export interface SeedGuestOptions {
  readonly callId: string;
  readonly guestName?: string;
  readonly present?: boolean;
  readonly credentialExpiresAt?: Date;
}

export const seedGuest = Effect.fn("test.seedGuest")(function* ({
  callId,
  guestName = "Greta Guest",
  present = false,
  credentialExpiresAt,
}: SeedGuestOptions) {
  const db = yield* PrismaService;

  const id = createId();

  return yield* db.callParticipant.create({
    data: {
      id,
      callId,
      kind: "guest",
      identity: `guest:${id}`,
      guestName,
      present,
      ...(credentialExpiresAt === undefined
        ? {}
        : {
            guestCredential: {
              create: { secretHash: "0".repeat(64), expiresAt: credentialExpiresAt },
            },
          }),
    },
  });
});
