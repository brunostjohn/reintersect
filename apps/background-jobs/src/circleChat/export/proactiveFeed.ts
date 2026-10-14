import type {
  ProactiveFeedbackEvent,
  ProactiveMessage,
} from "@reintersect/database/generatedClient";
import type { FeedContext, PageRequest, Pseudonymiser } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect, Option } from "effect";
import { pseudonymiserFor } from "./pseudonymise.ts";
import { idsWithPrefix, inIdOrder, isoOrNull, windowOf } from "./records.ts";
import { DELETED, redactIds } from "./redact.ts";
import { eligibleCircle, keyed, keysetPage, pageRows } from "./scope.ts";

const NOTE_PREFIX = "p:";

const FEEDBACK_PREFIX = "f:";

const PROACTIVE_HISTORY = Prisma.sql`
  SELECT ${Prisma.raw(`'${NOTE_PREFIX}'`)} || note."id" AS "id", note."teamId", note."createdAt"
  FROM "ProactiveMessage" AS note
  UNION ALL
  SELECT ${Prisma.raw(`'${FEEDBACK_PREFIX}'`)} || feedback."id", feedback."teamId",
    feedback."createdAt"
  FROM "ProactiveFeedbackEvent" AS feedback
`;

const HISTORY_KEYSET = { id: Prisma.sql`history."id"`, at: Prisma.sql`history."createdAt"` };

export const proactivePageRows = (request: PageRequest) =>
  pageRows(Prisma.sql`
    SELECT ${keyed(HISTORY_KEYSET)}
    FROM (${PROACTIVE_HISTORY}) AS history
    JOIN "Team" AS circle ON circle."id" = history."teamId"
    WHERE ${eligibleCircle(request.scope)}
      ${keysetPage(HISTORY_KEYSET, request)}
  `);

interface ProactiveScrub {
  readonly pseudonymiser: Pseudonymiser;
  readonly gone: ReadonlySet<string>;
}

const personOrNull = ({ pseudonymiser }: ProactiveScrub, memberId: string | null) =>
  Option.getOrNull(Option.map(Option.fromNullable(memberId), pseudonymiser.person));

const idOrDeleted = ({ gone }: ProactiveScrub, id: string | null) =>
  id !== null && gone.has(id) ? DELETED : id;

const noteRecord = (scrub: ProactiveScrub, note: ProactiveMessage) => ({
  id: `${NOTE_PREFIX}${note.id}`,
  event: "spoken",
  proactiveId: note.id,
  circleId: note.teamId,
  messageId: idOrDeleted(scrub, note.messageId),
  kind: note.kind,
  conversationId: idOrDeleted(scrub, note.postId),
  decisionId: note.decisionId,
  relatedConversationId: idOrDeleted(scrub, note.relatedPostId),
  citations: redactIds(scrub.gone, note.citations),
  dismissedAt: isoOrNull(note.dismissedAt),
  dismissedById: personOrNull(scrub, note.dismissedByMemberId),
  feedback: note.feedback,
  feedbackAt: isoOrNull(note.feedbackAt),
  feedbackById: personOrNull(scrub, note.feedbackByMemberId),
  at: note.createdAt.toISOString(),
  window: windowOf(note.teamId, note.createdAt),
});

const feedbackRecord = (scrub: ProactiveScrub, feedback: ProactiveFeedbackEvent) => ({
  id: `${FEEDBACK_PREFIX}${feedback.id}`,
  event: "feedback",
  proactiveId: feedback.proactiveId,
  circleId: feedback.teamId,
  messageId: idOrDeleted(scrub, feedback.messageId),
  kind: feedback.kind,
  conversationId: idOrDeleted(scrub, feedback.postId),
  memberId: scrub.pseudonymiser.person(feedback.memberId),
  feedback: feedback.feedback,
  dismissed: feedback.dismissed,
  noteDeleted: feedback.proactiveMessageId === null,
  at: feedback.createdAt.toISOString(),
  window: windowOf(feedback.teamId, feedback.createdAt),
});

export const proactiveRecords = Effect.fn("circleChat.export.proactiveRecords")(function* (
  ids: ReadonlyArray<string>,
  context: FeedContext,
) {
  const db = yield* PrismaService;

  const notes = yield* db.proactiveMessage.findMany({
    where: { id: { in: idsWithPrefix(ids, NOTE_PREFIX) } },
  });
  const feedback = yield* db.proactiveFeedbackEvent.findMany({
    where: { id: { in: idsWithPrefix(ids, FEEDBACK_PREFIX) } },
  });
  const scrub = { pseudonymiser: pseudonymiserFor(context, []), gone: context.gone };

  return inIdOrder(ids, [
    ...Array.map(notes, (note) => noteRecord(scrub, note)),
    ...Array.map(feedback, (event) => feedbackRecord(scrub, event)),
  ]);
});
