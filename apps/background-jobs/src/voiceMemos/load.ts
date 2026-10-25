import type { Prisma } from "@reintersect/database";
import type { MemoAudience } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Persons } from "@reintersect/effect/services";
import { userDisplayName } from "@reintersect/effect/utils";
import { Array, Effect, Option, pipe, String } from "effect";
import { CIRCLE_MEMBERS_MAX, CIRCLE_PERSONS_MAX, KEYTERMS_MAX } from "./constants.ts";

const MEMBER_NAME_SELECT = {
  id: true,
  person: { select: { id: true } },
  user: { select: { name: true, firstName: true, lastName: true } },
} satisfies Prisma.MemberSelect;

const VOICE_MEMO_JOB_SELECT = {
  id: true,
  organizationId: true,
  fileUploadId: true,
  teamId: true,
  commentId: true,
  memberChatMessageId: true,
  senderMemberId: true,
  durationMs: true,
  status: true,
  attempt: true,
  transcriptRevision: true,
  createdAt: true,
  fileUpload: { select: { objectUrl: true, bucket: true } },
  sender: { select: { userId: true } },
  team: { select: { name: true } },
  comment: {
    select: { postId: true, filing: true, createdAt: true, streamEntry: { select: { id: true } } },
  },
  memberChatMessage: { select: { fromMemberId: true, toMemberId: true } },
  _count: { select: { speakers: true } },
} satisfies Prisma.VoiceMemoSelect;

export type LoadedVoiceMemo = Prisma.VoiceMemoGetPayload<{ select: typeof VOICE_MEMO_JOB_SELECT }>;

export const loadVoiceMemo = Effect.fn("voiceMemos.load")(function* (memoId: string) {
  const db = yield* PrismaService;

  return yield* db.voiceMemo
    .findUnique({ where: { id: memoId }, select: VOICE_MEMO_JOB_SELECT })
    .pipe(Effect.map(Option.fromNullable));
});

type MemberName = Prisma.MemberGetPayload<{ select: typeof MEMBER_NAME_SELECT }>;

const audienceMembers = Effect.fn("voiceMemos.audienceMembers")(function* (memo: LoadedVoiceMemo) {
  const db = yield* PrismaService;

  const pair = Option.fromNullable(memo.memberChatMessage);

  if (Option.isSome(pair)) {
    return yield* db.member.findMany({
      where: { id: { in: [pair.value.fromMemberId, pair.value.toMemberId] } },
      select: MEMBER_NAME_SELECT,
    });
  }

  if (memo.teamId === null) return Array.empty<MemberName>();

  const memberships = yield* db.teamMember.findMany({
    where: { teamId: memo.teamId, disabled: false, member: { deactivated: false } },
    orderBy: { createdAt: "asc" },
    take: CIRCLE_MEMBERS_MAX,
    select: { member: { select: MEMBER_NAME_SELECT } },
  });

  return Array.map(memberships, ({ member }) => member);
});

const circlePersonIds = Effect.fn("voiceMemos.circlePersonIds")(function* (teamId: string | null) {
  const db = yield* PrismaService;

  if (teamId === null) return Array.empty<string>();

  const [memoSpeakers, callVoices] = yield* Effect.all(
    [
      db.voiceMemoSpeaker.findMany({
        where: { memo: { teamId }, personId: { not: null } },
        distinct: ["personId"],
        orderBy: { createdAt: "desc" },
        take: CIRCLE_PERSONS_MAX,
        select: { personId: true },
      }),
      db.callParticipant.findMany({
        where: { call: { teamId }, personId: { not: null } },
        distinct: ["personId"],
        take: CIRCLE_PERSONS_MAX,
        select: { personId: true },
      }),
    ],
    { concurrency: 2 },
  );

  return pipe(
    [...memoSpeakers, ...callVoices],
    Array.filterMap(({ personId }) => Option.fromNullable(personId)),
    Array.dedupe,
  );
});

const memberName = ({ user }: MemberName) =>
  Option.liftPredicate(userDisplayName(user, "").trim(), String.isNonEmpty);

export const loadMemoAudience = Effect.fn("voiceMemos.loadAudience")(function* (
  memo: LoadedVoiceMemo,
) {
  const persons = yield* Persons;

  const sender = yield* persons.ensureMemberPerson(memo.senderMemberId);
  const [members, seen] = yield* Effect.all([audienceMembers(memo), circlePersonIds(memo.teamId)], {
    concurrency: 2,
  });
  const [others, senders] = Array.partition(members, ({ id }) => id === memo.senderMemberId);
  const listeners = Array.dedupe(Array.filterMap(others, memberName));

  return {
    senderPersonId: sender.id,
    keyterms: pipe(
      Array.filterMap([...senders, ...others], memberName),
      Array.dedupe,
      Array.take(KEYTERMS_MAX),
    ),
    listeners,
    candidatePersonIds: pipe(
      [
        sender.id,
        ...Array.filterMap(members, ({ person }) => Option.fromNullable(person?.id)),
        ...seen,
      ],
      Array.dedupe,
    ),
  } satisfies MemoAudience;
});
