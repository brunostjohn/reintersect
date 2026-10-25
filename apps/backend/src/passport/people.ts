import type { PassportPersonDraft, PassportSubject } from "./types";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { userDisplayName } from "@reintersect/effect/utils";
import { Array, Effect, Number, Option, Order, pipe, Record, Schema } from "effect";
import {
  PASSPORT_FLOAT_DECIMALS,
  PASSPORT_PEOPLE_LIMIT,
  PASSPORT_PEOPLE_SCORE_WEIGHTS,
  PASSPORT_SHARED_CONVERSATION_LIMIT,
} from "./constants";

const SharedConversationRowsSchema = Schema.Array(
  Schema.Struct({ memberId: Schema.String, shared: Schema.Int }),
);

type ActivityCounts = Record.ReadonlyRecord<string, number>;

type PersonCounts = Pick<
  PassportPersonDraft,
  "sharedConversations" | "sharedDecisions" | "sharedCalls" | "directMessages"
>;

interface PeopleChapterOptions {
  readonly subject: PassportSubject;
  readonly circleIds: ReadonlyArray<string>;
}

const sharedConversationsSql = ({ subject, circleIds }: PeopleChapterOptions) => Prisma.sql`
  WITH bearer_actors AS (SELECT "id" FROM "Actor" WHERE "memberId" = ${subject.memberId}),
  mine AS (
    SELECT p."id" FROM "TeamMessageBoardPost" p
    WHERE p."authorId" IN (SELECT "id" FROM bearer_actors) AND p."teamId" = ANY(${circleIds}::text[])
    UNION
    SELECT c."postId" FROM "TeamMessageBoardPostComment" c
    JOIN "TeamMessageBoardPost" p ON p."id" = c."postId"
    WHERE c."authorId" IN (SELECT "id" FROM bearer_actors) AND c."internal" = false
      AND c."uploadStaged" = false AND p."teamId" = ANY(${circleIds}::text[])
  ),
  parts AS (
    SELECT p."id" AS "postId", p."authorId" FROM "TeamMessageBoardPost" p JOIN mine m ON m."id" = p."id"
    UNION
    SELECT c."postId", c."authorId" FROM "TeamMessageBoardPostComment" c JOIN mine m ON m."id" = c."postId"
    WHERE c."internal" = false AND c."uploadStaged" = false
  )
  SELECT a."memberId" AS "memberId", COUNT(DISTINCT parts."postId")::int AS "shared"
  FROM parts
  JOIN "Actor" a ON a."id" = parts."authorId"
  JOIN "member" mb ON mb."id" = a."memberId"
  WHERE a."memberId" <> ${subject.memberId} AND mb."organizationId" = ${subject.orgId}
    AND mb."deactivated" = false
  GROUP BY a."memberId"
  ORDER BY "shared" DESC, a."memberId" ASC
  LIMIT ${PASSPORT_SHARED_CONVERSATION_LIMIT}::int
`;

const sharedConversations = Effect.fn("passport.people.conversations")(function* (
  options: PeopleChapterOptions,
) {
  const db = yield* PrismaService;

  if (Array.isEmptyReadonlyArray(options.circleIds)) return Record.empty<string, number>();

  const rows = yield* db.$queryRaw(sharedConversationsSql(options));
  const decoded = yield* Schema.decodeUnknown(SharedConversationRowsSchema)(rows).pipe(
    Effect.orDie,
  );

  return Record.fromIterableWith(decoded, ({ memberId, shared }) => [memberId, shared]);
});

const countByMember = (memberIds: ReadonlyArray<string>) =>
  pipe(
    memberIds,
    Array.groupBy((memberId) => memberId),
    Record.map((group) => group.length),
  );

const sharedCalls = Effect.fn("passport.people.calls")(function* ({
  subject,
  circleIds,
}: PeopleChapterOptions) {
  const db = yield* PrismaService;

  const rows = yield* db.callParticipant.groupBy({
    by: ["memberId", "callId"],
    where: {
      memberId: { not: null, notIn: [subject.memberId] },
      firstJoinedAt: { not: null },
      call: {
        organizationId: subject.orgId,
        teamId: { in: [...circleIds] },
        participants: { some: { memberId: subject.memberId, firstJoinedAt: { not: null } } },
      },
    },
  });

  return countByMember(Array.filterMap(rows, ({ memberId }) => Option.fromNullable(memberId)));
});

const sharedDecisions = Effect.fn("passport.people.decisions")(function* ({
  subject,
  circleIds,
}: PeopleChapterOptions) {
  const db = yield* PrismaService;

  const rows = yield* db.teamMessageBoardPostDecisionParticipant.findMany({
    where: {
      memberId: { not: subject.memberId },
      decision: {
        currentForPost: { isNot: null },
        post: { teamId: { in: [...circleIds] } },
        participants: { some: { memberId: subject.memberId } },
      },
    },
    select: { memberId: true },
  });

  return countByMember(Array.map(rows, ({ memberId }) => memberId));
});

const directMessages = Effect.fn("passport.people.directMessages")(function* (
  subject: PassportSubject,
) {
  const db = yield* PrismaService;

  const rows = yield* db.memberChatConversation.findMany({
    where: {
      fromMemberId: subject.memberId,
      messageCount: { gt: 0 },
      toMember: { organizationId: subject.orgId, deactivated: false },
    },
    select: { toMemberId: true, messageCount: true },
  });

  return Record.fromIterableWith(rows, ({ toMemberId, messageCount }) => [
    toMemberId,
    messageCount,
  ]);
});

interface PassportAvatarSource {
  readonly image: string | null;
  readonly imageTransformedAt: Date | null;
}

export const passportAvatar = ({ image, imageTransformedAt }: PassportAvatarSource) =>
  pipe(
    Option.fromNullable(image),
    Option.map((value) => ({
      image: value,
      imageTransformedAt: imageTransformedAt?.getTime() ?? null,
    })),
    Option.getOrNull,
  );

const countOf = (counts: ActivityCounts, memberId: string) =>
  Option.getOrElse(Record.get(counts, memberId), () => 0);

const personScore = (counts: PersonCounts) =>
  Number.round(
    PASSPORT_PEOPLE_SCORE_WEIGHTS.conversations * Math.log1p(counts.sharedConversations) +
      PASSPORT_PEOPLE_SCORE_WEIGHTS.decisions * Math.log1p(counts.sharedDecisions) +
      PASSPORT_PEOPLE_SCORE_WEIGHTS.calls * Math.log1p(counts.sharedCalls) +
      PASSPORT_PEOPLE_SCORE_WEIGHTS.directMessages * Math.log1p(counts.directMessages),
    PASSPORT_FLOAT_DECIMALS,
  );

const byStanding = Order.combineAll([
  Order.mapInput(Order.reverse(Order.number), ({ score }: PassportPersonDraft) => score),
  Order.mapInput(Order.string, ({ name }: PassportPersonDraft) => name),
  Order.mapInput(Order.string, ({ memberId }: PassportPersonDraft) => memberId),
]);

export const peopleChapter = Effect.fn("passport.people")(function* (
  options: PeopleChapterOptions,
) {
  const db = yield* PrismaService;

  const [conversations, calls, decisions, messages] = yield* Effect.all(
    [
      sharedConversations(options),
      sharedCalls(options),
      sharedDecisions(options),
      directMessages(options.subject),
    ],
    { concurrency: 4 },
  );
  const candidateIds = pipe(
    [conversations, calls, decisions, messages],
    Array.flatMap((counts) => Record.keys(counts)),
    Array.dedupe,
  );

  const members = yield* db.member.findMany({
    where: {
      id: { in: candidateIds, not: options.subject.memberId },
      organizationId: options.subject.orgId,
      deactivated: false,
    },
    select: {
      id: true,
      user: {
        select: {
          name: true,
          firstName: true,
          lastName: true,
          image: true,
          imageTransformedAt: true,
        },
      },
    },
  });
  const people = pipe(
    members,
    Array.map(({ id, user }) => {
      const counts = {
        sharedConversations: countOf(conversations, id),
        sharedDecisions: countOf(decisions, id),
        sharedCalls: countOf(calls, id),
        directMessages: countOf(messages, id),
      };

      return {
        memberId: id,
        name: userDisplayName(user),
        avatar: passportAvatar(user),
        score: personScore(counts),
        ...counts,
      } satisfies PassportPersonDraft;
    }),
    Array.filter(({ score }) => score > 0),
    Array.sort(byStanding),
    Array.take(PASSPORT_PEOPLE_LIMIT),
  );

  yield* Effect.annotateCurrentSpan({
    "passport.people.candidates": candidateIds.length,
    "passport.people.count": people.length,
  });

  return pipe(people, Option.liftPredicate(Array.isNonEmptyReadonlyArray<PassportPersonDraft>));
});
