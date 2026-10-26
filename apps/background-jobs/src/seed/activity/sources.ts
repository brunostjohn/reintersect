import { ReintersectAppManifestSchema } from "@reintersect/api/apps";
import { AUSTIN_MEMBER_ID, FABIA_MEMBER_ID, PrismaService } from "@reintersect/database";
import { appAccessDigest, appAccessGrants, appManifestHash } from "@reintersect/effect/services";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { Array, Duration, Effect, Order, Schema } from "effect";
import { seedCuid } from "./ids";

const MINUTE = Duration.toMillis(Duration.minutes(1));

const EMPTY_DOCUMENT = { type: "doc", content: [] };

const PAIR = Array.sort([FABIA_MEMBER_ID, AUSTIN_MEMBER_ID], Order.string);

const partnerOf = (memberId: string) =>
  memberId === FABIA_MEMBER_ID ? AUSTIN_MEMBER_ID : FABIA_MEMBER_ID;

export const MOVE_THREAD = [
  {
    id: seedCuid("seedact-move-m1"),
    from: FABIA_MEMBER_ID,
    text: "Can we tighten the pricing page copy before Thursday's launch?",
  },
  {
    id: seedCuid("seedact-move-m2"),
    from: AUSTIN_MEMBER_ID,
    text: "Yes. The hero still says starting at $12, it should be $15 per seat.",
  },
  {
    id: seedCuid("seedact-move-m3"),
    from: FABIA_MEMBER_ID,
    text: "Agreed. Should we drop the annual toggle? Almost nobody uses it.",
  },
  {
    id: seedCuid("seedact-move-m4"),
    from: AUSTIN_MEMBER_ID,
    text: "I'd keep it but default to monthly. I'm drafting the FAQ answers now.",
  },
  {
    id: seedCuid("seedact-move-m5"),
    from: FABIA_MEMBER_ID,
    text: "Great. Let's move this into All Hands so marketing can weigh in.",
  },
] as const;

export const PROMISE_MESSAGE_ID = seedCuid("seedact-promise-msg");

const MISSED_CALL_MESSAGE_ID = seedCuid("seedact-call-missed-msg");

const MOVE_SYSTEM_MESSAGE_ID = seedCuid("seedact-move-system");

interface SeedDmMessageOptions {
  readonly id: string;
  readonly from: string;
  readonly at: number;
  readonly text?: string;
  readonly kind?: "message" | "system" | "call";
  readonly systemData?: object;
  readonly callId?: string;
}

const seedDmMessage = Effect.fn("seed.activity.dmMessage")(function* ({
  id,
  from,
  at,
  text,
  kind = "message",
  systemData,
  callId,
}: SeedDmMessageOptions) {
  const db = yield* PrismaService;

  return yield* db.memberChatMessage.upsert({
    where: { id },
    create: {
      id,
      content: text === undefined ? EMPTY_DOCUMENT : textDocument(text),
      kind,
      systemData,
      callId,
      fromMemberId: from,
      toMemberId: partnerOf(from),
      createdAt: new Date(at),
      updatedAt: new Date(at),
    },
    update: {},
    select: { id: true, fromMemberId: true, createdAt: true },
  });
});

interface SeedMoveThreadOptions {
  readonly moveRequestId: string;
  readonly teamId: string;
  readonly now: number;
}

export const seedMoveThread = Effect.fn("seed.activity.moveThread")(function* ({
  moveRequestId,
  teamId,
  now,
}: SeedMoveThreadOptions) {
  const db = yield* PrismaService;

  const start = now - 5 * 60 * MINUTE;
  const messages = yield* Effect.forEach(MOVE_THREAD, (message, index) =>
    seedDmMessage({ ...message, at: start + index * 4 * MINUTE }),
  );
  const preview = Array.map(messages, (message, index) => ({
    messageId: message.id,
    authorMemberId: message.fromMemberId,
    createdAt: message.createdAt.getTime(),
    text: MOVE_THREAD[index]?.text ?? "",
  }));

  yield* db.dmMoveRequest.update({
    where: { id: moveRequestId },
    data: { messageIds: Array.map(messages, ({ id }) => id), preview },
  });
  yield* seedDmMessage({
    id: MOVE_SYSTEM_MESSAGE_ID,
    from: FABIA_MEMBER_ID,
    at: start + MOVE_THREAD.length * 4 * MINUTE,
    kind: "system",
    systemData: { type: "moveRequest", moveRequestId, teamId, messageCount: messages.length },
  });
});

interface SeedDmSourcesOptions {
  readonly missedCallId: string;
  readonly missedAt: number;
  readonly now: number;
}

export const seedDmSources = Effect.fn("seed.activity.dmSources")(function* ({
  missedCallId,
  missedAt,
  now,
}: SeedDmSourcesOptions) {
  const db = yield* PrismaService;

  yield* seedDmMessage({
    id: PROMISE_MESSAGE_ID,
    from: AUSTIN_MEMBER_ID,
    at: now - 26 * 60 * MINUTE,
    text: "I'll send you the launch checklist before the end of the day.",
  });
  yield* seedDmMessage({
    id: MISSED_CALL_MESSAGE_ID,
    from: FABIA_MEMBER_ID,
    at: missedAt,
    kind: "call",
    callId: missedCallId,
    systemData: { type: "call", phase: "missed" },
  });

  const total = yield* db.memberChatMessage.count({
    where: {
      OR: [
        { fromMemberId: FABIA_MEMBER_ID, toMemberId: AUSTIN_MEMBER_ID },
        { fromMemberId: AUSTIN_MEMBER_ID, toMemberId: FABIA_MEMBER_ID },
      ],
    },
  });

  yield* Effect.forEach(
    PAIR,
    (fromMemberId) =>
      db.memberChatConversation.upsert({
        where: {
          fromMemberId_toMemberId: { fromMemberId, toMemberId: partnerOf(fromMemberId) },
        },
        create: {
          fromMemberId,
          toMemberId: partnerOf(fromMemberId),
          eventCount: total,
          messageCount: total,
          unreadCount: fromMemberId === FABIA_MEMBER_ID ? 1 : 0,
        },
        update: { eventCount: total, messageCount: total },
      }),
    { discard: true },
  );
});

export const PROMISE_SOURCE = {
  source: "dm" as const,
  sourceKey: `dm:${PROMISE_MESSAGE_ID}:0`,
  dmMessageId: PROMISE_MESSAGE_ID,
  pairMemberAId: PAIR[0] ?? FABIA_MEMBER_ID,
  pairMemberBId: PAIR[1] ?? AUSTIN_MEMBER_ID,
};

const GUEST_EMAIL = "maya@northwind.example";

interface SeedCallAttendeesOptions {
  readonly callId: string;
  readonly now: number;
}

export const seedCallAttendees = Effect.fn("seed.activity.callAttendees")(function* ({
  callId,
  now,
}: SeedCallAttendeesOptions) {
  const db = yield* PrismaService;

  yield* Effect.forEach(
    [FABIA_MEMBER_ID, AUSTIN_MEMBER_ID],
    (memberId) =>
      db.callParticipant.upsert({
        where: { id: seedCuid(`${callId}-member-${memberId}`) },
        create: {
          id: seedCuid(`${callId}-member-${memberId}`),
          callId,
          kind: "member",
          identity: `member:${memberId}`,
          memberId,
          invitedAt: new Date(now - 60 * MINUTE),
        },
        update: {},
      }),
    { discard: true },
  );
  yield* db.callInvite.upsert({
    where: { callId_email: { callId, email: GUEST_EMAIL } },
    create: { callId, email: GUEST_EMAIL, invitedById: FABIA_MEMBER_ID },
    update: {},
  });
});

const LAUNCHPAD_MANIFEST = {
  schemaVersion: 1,
  name: "Launchpad",
  slug: "seedact-launchpad",
  hosting: "reintersect",
  scopes: ["conversations:read", "replies:write"],
  egressHosts: ["api.launchpad.example"],
  domains: [],
  env: [],
  blocks: [],
  references: [],
  messageActions: [],
  events: ["block.created"],
};

export const launchpadVersionFields = Effect.gen(function* () {
  const manifest = yield* Schema.decodeUnknown(ReintersectAppManifestSchema)(
    LAUNCHPAD_MANIFEST,
  ).pipe(Effect.orDie);
  const encoded = yield* Schema.encode(ReintersectAppManifestSchema)(manifest).pipe(Effect.orDie);

  return {
    manifest: encoded,
    manifestHash: appManifestHash(encoded),
    accessDigest: appAccessDigest(appAccessGrants(manifest)),
  };
});

interface SeedCircleAdderOptions {
  readonly teamId: string;
  readonly adderMemberId: string;
  readonly addedMemberId: string;
}

export const seedCircleAdder = Effect.fn("seed.activity.circleAdder")(function* ({
  teamId,
  adderMemberId,
  addedMemberId,
}: SeedCircleAdderOptions) {
  const db = yield* PrismaService;

  const added = yield* db.teamMember.findUniqueOrThrow({
    where: { teamId_memberId: { teamId, memberId: addedMemberId } },
    select: { joinedAt: true, createdAt: true },
  });
  const joinedAt = new Date((added.joinedAt ?? added.createdAt).getTime() - 24 * 60 * MINUTE);

  yield* db.teamMember.upsert({
    where: { teamId_memberId: { teamId, memberId: adderMemberId } },
    create: {
      id: seedCuid(`seedact-adder-${teamId}`),
      teamId,
      memberId: adderMemberId,
      role: "admin",
      createdAt: joinedAt,
      joinedAt,
      readState: { create: {} },
    },
    update: {},
  });
});
