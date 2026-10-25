import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Array, Effect } from "effect";
import { seedPost } from "./appSeeds";

export const VOICE_PRIVATE_TEAM_ID = "voiceprivatecircle0000001";

const VOICE_SEED_AT = new Date("2026-10-20T09:00:00.000Z");

const MEMO_DOC = {
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "Voice memo" }] }],
};

export const seedPrivateVoiceCircle = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.team.create({
    data: {
      id: VOICE_PRIVATE_TEAM_ID,
      name: "Voice lab",
      slug: "voice-lab",
      emoji: "🎙️",
      orgId: REINTERSECT_ORG_ID,
      createdAt: VOICE_SEED_AT,
      head: { create: { createdAt: VOICE_SEED_AT } },
      teamMembers: { create: { memberId: BRUNO_MEMBER_ID, role: "owner" } },
    },
  });

  return VOICE_PRIVATE_TEAM_ID;
});

interface SeedPersonOptions {
  readonly id?: string;
  readonly name: string;
  readonly kind?: "member" | "external";
  readonly memberId?: string | null;
  readonly email?: string | null;
  readonly mergedIntoId?: string | null;
}

export const seedPerson = Effect.fn("test.seedPerson")(function* ({
  id = createId(),
  name,
  kind = "external",
  memberId = null,
  email = null,
  mergedIntoId = null,
}: SeedPersonOptions) {
  const db = yield* PrismaService;

  yield* db.person.create({
    data: {
      id,
      organizationId: REINTERSECT_ORG_ID,
      kind,
      memberId,
      name,
      normalizedName: name.toLowerCase(),
      email,
      mergedIntoId,
    },
  });

  return id;
});

interface SeedCircleVoiceMemoOptions {
  readonly teamId?: string;
  readonly speakers?: number;
}

export const seedCircleVoiceMemo = Effect.fn("test.seedCircleVoiceMemo")(function* ({
  teamId = ALL_HANDS_TEAM_ID,
  speakers = 2,
}: SeedCircleVoiceMemoOptions) {
  const db = yield* PrismaService;

  const author = yield* db.actor.findFirstOrThrow({
    where: { memberId: BRUNO_MEMBER_ID },
    select: { id: true },
  });
  const comment = yield* db.teamMessageBoardPostComment.create({
    data: { postId: null, teamId, authorId: author.id, content: MEMO_DOC },
    select: { id: true },
  });
  const upload = yield* db.fileUpload.create({
    data: {
      fileName: "memo.webm",
      mimeType: "audio/webm",
      fileSize: 2048,
      memberId: BRUNO_MEMBER_ID,
      bucket: "aphrodite",
      objectUrl: `voice/memos/${createId()}.webm`,
      status: "Uploaded",
      teamId,
      commentId: comment.id,
    },
    select: { id: true },
  });
  const memo = yield* db.voiceMemo.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      fileUploadId: upload.id,
      teamId,
      commentId: comment.id,
      senderMemberId: BRUNO_MEMBER_ID,
      durationMs: 42_000,
      status: "ready",
      createdAt: VOICE_SEED_AT,
      speakers: { create: Array.makeBy(speakers, (index) => ({ index })) },
    },
    select: { id: true, speakers: { select: { id: true }, orderBy: { index: "asc" } } },
  });

  return {
    memoId: memo.id,
    commentId: comment.id,
    speakerIds: Array.map(memo.speakers, ({ id }) => id),
  };
});

interface SeedRoomCallOptions {
  readonly teamId?: string;
  readonly voices?: number;
}

export const seedRoomCall = Effect.fn("test.seedRoomCall")(function* ({
  teamId = ALL_HANDS_TEAM_ID,
  voices = 2,
}: SeedRoomCallOptions) {
  const db = yield* PrismaService;

  const callId = createId();
  const postId = yield* seedPost({ teamId });

  yield* db.call.create({
    data: {
      id: callId,
      organizationId: REINTERSECT_ORG_ID,
      teamId,
      postId,
      createdById: BRUNO_MEMBER_ID,
      status: "ended",
      origin: "room",
      shareToken: `${callId}-share`,
      roomName: `${callId}-room`,
      startedAt: VOICE_SEED_AT,
      endedAt: new Date(VOICE_SEED_AT.getTime() + 30 * 60_000),
    },
  });

  const device = yield* db.callParticipant.create({
    data: {
      callId,
      kind: "member",
      identity: `member:${FABIA_MEMBER_ID}`,
      memberId: FABIA_MEMBER_ID,
      roomDevice: true,
    },
    select: { id: true },
  });
  const voiceIds = yield* Effect.forEach(
    Array.makeBy(voices, (index) => index),
    (voiceIndex) =>
      db.callParticipant
        .create({
          data: {
            callId,
            kind: "voice",
            identity: `voice:${device.id}:${voiceIndex}`,
            deviceParticipantId: device.id,
            voiceIndex,
            voiceResolution: "pending",
          },
          select: { id: true },
        })
        .pipe(Effect.map(({ id }) => id)),
  );

  return { callId, deviceId: device.id, voiceIds };
});

interface SeedCallGuestOptions {
  readonly callId: string;
  readonly personId?: string | null;
  readonly emailVerifiedAt?: Date | null;
  readonly enrollsVoice?: boolean;
}

export const seedCallGuest = Effect.fn("test.seedCallGuest")(function* ({
  callId,
  personId = null,
  emailVerifiedAt = null,
  enrollsVoice = false,
}: SeedCallGuestOptions) {
  const db = yield* PrismaService;

  const id = createId();

  yield* db.callParticipant.create({
    data: {
      id,
      callId,
      kind: "guest",
      identity: `guest:${id}`,
      guestName: "Sam",
      guestEmail: "sam@acme.com",
      personId,
      emailVerifiedAt,
      enrollsVoice,
      firstJoinedAt: VOICE_SEED_AT,
    },
  });

  return id;
});

interface SeedExternalWaitOptions {
  readonly teamId?: string;
  readonly personId: string;
}

export const seedExternalWait = Effect.fn("test.seedExternalWait")(function* ({
  teamId = ALL_HANDS_TEAM_ID,
  personId,
}: SeedExternalWaitOptions) {
  const db = yield* PrismaService;

  const postId = createId();

  yield* db.teamMessageBoardPost.create({
    data: {
      id: postId,
      teamId,
      authorId: BRUNO_MEMBER_ID,
      title: MEMO_DOC,
      content: MEMO_DOC,
      fromChat: true,
    },
  });
  yield* db.conversationCard.create({ data: { id: postId, teamId, titleText: "Pricing" } });

  const wait = yield* db.conversationExternalWait.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      teamId,
      postId,
      personId,
      since: VOICE_SEED_AT,
      why: "Asked for the revised quote",
      source: "call",
      sourceRef: createId(),
    },
    select: { id: true },
  });

  return { postId, waitId: wait.id };
});

interface SeedPersonPromiseOptions {
  readonly teamId?: string | null;
  readonly personId: string;
  readonly owedToMemberId?: string | null;
  readonly voiceMemoId?: string | null;
  readonly callId?: string | null;
  readonly status?: "open" | "kept" | "dropped";
}

export const seedPersonPromise = Effect.fn("test.seedPersonPromise")(function* ({
  teamId = ALL_HANDS_TEAM_ID,
  personId,
  owedToMemberId = null,
  voiceMemoId = null,
  callId = null,
  status = "open",
}: SeedPersonPromiseOptions) {
  const db = yield* PrismaService;

  const promise = yield* db.personPromise.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      personId,
      teamId,
      owedToMemberId,
      text: "Send the revised quote",
      source: voiceMemoId === null ? "call" : "memo",
      sourceKey: createId(),
      voiceMemoId,
      callId,
      status,
    },
    select: { id: true },
  });

  return promise.id;
});
