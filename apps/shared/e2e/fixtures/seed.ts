import { CALL_SUMMARY_SCHEMA_VERSION, type CallSummary } from "@reintersect/calls";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  PrismaClientService,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { guestIdentity, hashSecret, memberIdentity } from "@reintersect/effect/calls";
import { LivePrismaLayer } from "@reintersect/effect/services";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { Array, Effect, Layer } from "effect";
import {
  CHAT_COUNT,
  chatMessage,
  chatMessageId,
  EXPIRED_RECAP_TOKEN,
  READY_CALL_ID,
  READY_CALL_TITLE,
  READY_RECAP_TOKEN,
  READY_SUMMARY_HEADLINE,
  RSVP_CALENDAR_TOKEN,
  RSVP_CALL_ID,
  RSVP_CALL_TITLE,
  RSVP_ONE_CLICK_TOKEN,
  SEGMENT_COUNT,
  transcriptLine,
  WRITING_CALL_ID,
  WRITING_CALL_TITLE,
  WRITING_RECAP_TOKEN,
} from "$e2e/fixtures/shareData";

const TRANSCRIPT_VERSION = 1;

const TIME_ZONE = "Europe/Dublin";

const STARTED_AT_MS = Date.UTC(2026, 8, 22, 15, 0);

const FIRST_LINE_MS = 8000;

const SEGMENT_STEP_MS = 6000;

const SEGMENT_LENGTH_MS = 5000;

const LINES_PER_TURN = 3;

const CHAT_START_MS = 20_000;

const CHAT_STEP_MS = 7000;

const OUTRO_MS = 12_000;

const CALL_LENGTH_MS = FIRST_LINE_MS + SEGMENT_COUNT * SEGMENT_STEP_MS + OUTRO_MS;

const INVITED_AT = new Date(STARTED_AT_MS - 86_400_000);

const STARTED_AT = new Date(STARTED_AT_MS);

const ENDED_AT = new Date(STARTED_AT_MS + CALL_LENGTH_MS);

const GUEST_RECAP_EXPIRED_AT = new Date(Date.UTC(2026, 0, 1));

const RSVP_SCHEDULED_FOR = new Date(Date.UTC(2032, 2, 12, 15, 0));

const SPEAKERS = {
  bruno: "e2e-share-ready-bruno",
  priya: "e2e-share-ready-priya",
} as const;

const SEEDED_CALL_IDS = [READY_CALL_ID, WRITING_CALL_ID, RSVP_CALL_ID];

const CALL_HOME = {
  organizationId: REINTERSECT_ORG_ID,
  teamId: ALL_HANDS_TEAM_ID,
  postId: ALL_HANDS_DISCUSSION_POST_ID,
  createdById: BRUNO_MEMBER_ID,
};

const READY_SUMMARY = {
  schemaVersion: CALL_SUMMARY_SCHEMA_VERSION,
  headline: READY_SUMMARY_HEADLINE,
  overview: {
    text: "Bruno and Priya agreed the rollout order, the support note and when to pause.",
    cites: ["s3", "s12"],
  },
  purposes: ["review"],
  counterpart: null,
  nextSteps: [{ text: "Send the rollout note to support.", owner: "m1", due: null, cites: ["s9"] }],
  topics: [
    {
      title: "Rollout order",
      purpose: "review",
      items: [
        {
          _tag: "point",
          text: "Start with the ten largest workspaces, then the long tail.",
          cites: ["s6"],
          details: [],
        },
      ],
    },
  ],
} satisfies CallSummary;

const wordCount = (text: string) => text.split(/\s+/u).filter(Boolean).length;

const speakerAt = (seq: number) =>
  Math.floor(seq / LINES_PER_TURN) % 2 === 0 ? SPEAKERS.bruno : SPEAKERS.priya;

const segmentRow = (seq: number) => {
  const startMs = FIRST_LINE_MS + seq * SEGMENT_STEP_MS;
  const text = transcriptLine(seq);

  return {
    id: `e2e-share-segment-${seq}`,
    callId: READY_CALL_ID,
    transcriptVersion: TRANSCRIPT_VERSION,
    seq,
    participantId: speakerAt(seq),
    listenSessionId: "e2e-share-ready-listen",
    trackSid: "TR_e2e_share",
    startMs,
    endMs: startMs + SEGMENT_LENGTH_MS,
    text,
    confidence: 0.96,
    wordCount: wordCount(text),
  };
};

const chatRow = (index: number) => ({
  id: chatMessageId(index),
  callId: READY_CALL_ID,
  participantId: index % 2 === 0 ? SPEAKERS.bruno : SPEAKERS.priya,
  body: JSON.stringify(textDocument(chatMessage(index))),
  createdAt: new Date(STARTED_AT_MS + CHAT_START_MS + index * CHAT_STEP_MS),
});

const attendance = (joinedAt: Date) => ({
  present: false,
  firstJoinedAt: joinedAt,
  lastJoinedAt: joinedAt,
  lastLeftAt: ENDED_AT,
  joinCount: 1,
  createdAt: INVITED_AT,
});

const clearSeededCalls = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.call.deleteMany({ where: { id: { in: SEEDED_CALL_IDS } } });
});

const createReadyCall = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.call.create({
    data: {
      ...CALL_HOME,
      id: READY_CALL_ID,
      status: "ended",
      title: READY_CALL_TITLE,
      scheduledFor: STARTED_AT,
      durationMinutes: 30,
      timeZone: TIME_ZONE,
      shareToken: "e2e-share-ready-join",
      recapShareToken: READY_RECAP_TOKEN,
      recapSharedAt: ENDED_AT,
      recapSharedById: BRUNO_MEMBER_ID,
      roomName: "e2e-share-ready-room",
      startedAt: STARTED_AT,
      endedAt: ENDED_AT,
      endedById: BRUNO_MEMBER_ID,
      endReason: "roomFinished",
      durationSeconds: Math.round(CALL_LENGTH_MS / 1000),
      lastMemberLeftAt: ENDED_AT,
      timelineOriginMs: BigInt(STARTED_AT_MS),
      transcriptVersion: TRANSCRIPT_VERSION,
      processingStatus: "ready",
      summary: READY_SUMMARY,
      summaryTranscriptVersion: TRANSCRIPT_VERSION,
      summaryAt: ENDED_AT,
      createdAt: INVITED_AT,
    },
  });
  yield* db.callParticipant.createMany({
    data: [
      {
        ...attendance(STARTED_AT),
        id: SPEAKERS.bruno,
        callId: READY_CALL_ID,
        kind: "member",
        identity: memberIdentity(BRUNO_MEMBER_ID),
        memberId: BRUNO_MEMBER_ID,
      },
      {
        ...attendance(new Date(STARTED_AT_MS + 900)),
        id: SPEAKERS.priya,
        callId: READY_CALL_ID,
        kind: "guest",
        identity: guestIdentity(SPEAKERS.priya),
        guestName: "Priya Shah",
        guestEmail: "priya@lumen.test",
      },
    ],
  });
  yield* db.callListenSession.create({
    data: {
      id: "e2e-share-ready-listen",
      callId: READY_CALL_ID,
      runId: "e2e-share-ready-run",
      startedAt: STARTED_AT,
      endedAt: ENDED_AT,
      endReason: "drained",
      segmentCount: SEGMENT_COUNT,
    },
  });
  yield* db.callTranscriptSegment.createMany({ data: Array.makeBy(SEGMENT_COUNT, segmentRow) });
  yield* db.callChatMessage.createMany({ data: Array.makeBy(CHAT_COUNT, chatRow) });
  yield* db.callInvite.create({
    data: {
      id: "e2e-share-expired-invite",
      callId: READY_CALL_ID,
      email: "expired@lumen.test",
      invitedById: BRUNO_MEMBER_ID,
      sentAt: INVITED_AT,
      recapTokenHash: hashSecret(EXPIRED_RECAP_TOKEN),
      recapSentAt: ENDED_AT,
      recapExpiresAt: GUEST_RECAP_EXPIRED_AT,
    },
  });
});

const createWritingCall = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.call.create({
    data: {
      ...CALL_HOME,
      id: WRITING_CALL_ID,
      status: "ended",
      title: WRITING_CALL_TITLE,
      shareToken: "e2e-share-writing-join",
      recapShareToken: WRITING_RECAP_TOKEN,
      recapSharedAt: ENDED_AT,
      recapSharedById: BRUNO_MEMBER_ID,
      roomName: "e2e-share-writing-room",
      startedAt: STARTED_AT,
      endedAt: ENDED_AT,
      endedById: BRUNO_MEMBER_ID,
      endReason: "roomFinished",
      durationSeconds: Math.round(CALL_LENGTH_MS / 1000),
      transcriptVersion: TRANSCRIPT_VERSION,
      processingStatus: "summarizing",
      createdAt: INVITED_AT,
    },
  });
});

interface RsvpInviteOptions {
  readonly id: string;
  readonly email: string;
  readonly token: string;
}

const rsvpInvite = ({ id, email, token }: RsvpInviteOptions) => ({
  id,
  callId: RSVP_CALL_ID,
  email,
  invitedById: BRUNO_MEMBER_ID,
  tokenHash: hashSecret(token),
  sentAt: INVITED_AT,
  createdAt: INVITED_AT,
});

const createRsvpCall = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.call.create({
    data: {
      ...CALL_HOME,
      id: RSVP_CALL_ID,
      status: "scheduled",
      title: RSVP_CALL_TITLE,
      scheduledFor: RSVP_SCHEDULED_FOR,
      durationMinutes: 30,
      timeZone: TIME_ZONE,
      shareToken: "e2e-share-rsvp-join",
      roomName: "e2e-share-rsvp-room",
      createdAt: INVITED_AT,
    },
  });
  yield* db.callInvite.createMany({
    data: [
      rsvpInvite({
        id: "e2e-share-rsvp-one-click",
        email: "one-click@lumen.test",
        token: RSVP_ONE_CLICK_TOKEN,
      }),
      rsvpInvite({
        id: "e2e-share-rsvp-calendar",
        email: "calendar@lumen.test",
        token: RSVP_CALENDAR_TOKEN,
      }),
    ],
  });
});

const disconnect = Effect.flatMap(PrismaClientService, (client) =>
  Effect.promise(() => client.$disconnect()),
);

const SeedLayer = PrismaService.Default.pipe(Layer.provideMerge(LivePrismaLayer));

export const seedSharedRecaps = () =>
  Effect.runPromise(
    Effect.all([clearSeededCalls, createReadyCall, createWritingCall, createRsvpCall], {
      discard: true,
    }).pipe(
      Effect.ensuring(disconnect),
      Effect.withSpan("e2e.shared.seed"),
      Effect.provide(SeedLayer),
    ),
  );
