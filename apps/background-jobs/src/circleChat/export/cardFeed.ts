import type { FeedContext, PageRequest } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect, Option, pipe } from "effect";
import { pseudonymiserFor } from "./pseudonymise.ts";
import { inIdOrder, isoOrNull, scrubNullable, windowOf } from "./records.ts";
import { DELETED, redactIds, redactJson } from "./redact.ts";
import { eligibleCircle, keyed, keysetPage, liveConversation, pageRows } from "./scope.ts";

const CHANGE_KEYSET = { id: Prisma.sql`change."id"`, at: Prisma.sql`change."createdAt"` };

export const cardPageRows = (request: PageRequest) =>
  pageRows(Prisma.sql`
    SELECT ${keyed(CHANGE_KEYSET)}
    FROM "ConversationStatusChange" AS change
    JOIN "Team" AS circle ON circle."id" = change."teamId"
    WHERE ${eligibleCircle(request.scope)}
      AND (
        COALESCE(change."conversationId", change."postId") IS NULL
        OR (
          ${liveConversation(
            request.scope,
            Prisma.sql`COALESCE(change."conversationId", change."postId")`,
          )}
        )
      )
      ${keysetPage(CHANGE_KEYSET, request)}
  `);

const STATUS_CHANGE_SELECT = {
  id: true,
  teamId: true,
  postId: true,
  conversationId: true,
  fromPhase: true,
  toPhase: true,
  fromStatusId: true,
  toStatusId: true,
  source: true,
  actorMemberId: true,
  why: true,
  whyMessageId: true,
  evidenceMessageIds: true,
  waitingOnMemberIds: true,
  waitingOnRoom: true,
  cause: true,
  cardTaskRequestKey: true,
  cardTask: true,
  confidence: true,
  promptVersion: true,
  rulesVersion: true,
  evidenceAt: true,
  createdAt: true,
  card: {
    select: {
      titleText: true,
      titleSource: true,
      phase: true,
      circleStatusId: true,
      phaseSource: true,
      whereStands: true,
      waitingWhy: true,
      waitingOnRoom: true,
      agreedStatement: true,
      agreedMessageId: true,
      agreedEvidenceMessageIds: true,
      agreedAt: true,
      openQuestions: true,
      lastMessageAt: true,
      revision: true,
    },
  },
} satisfies Prisma.ConversationStatusChangeSelect;

export const cardRecords = Effect.fn("circleChat.export.cardRecords")(function* (
  ids: ReadonlyArray<string>,
  context: FeedContext,
) {
  const db = yield* PrismaService;

  const rows = inIdOrder(
    ids,
    yield* db.conversationStatusChange.findMany({
      where: { id: { in: [...ids] } },
      select: STATUS_CHANGE_SELECT,
    }),
  );
  const pseudonymiser = pseudonymiserFor(
    context,
    Array.map(rows, ({ teamId, createdAt }) => windowOf(teamId, createdAt)),
  );
  const isGone = (id: string | null) => id !== null && context.gone.has(id);

  return Array.map(rows, ({ teamId, postId, conversationId, card, ...change }) => {
    const window = windowOf(teamId, change.createdAt);
    const scrub = (value: string | null) => scrubNullable({ pseudonymiser, window, value });
    const scrubUnless = (gone: boolean, value: string | null) =>
      gone && value !== null ? DELETED : scrub(value);

    return {
      id: change.id,
      circleId: teamId,
      conversationId: conversationId ?? postId,
      fromPhase: change.fromPhase,
      toPhase: change.toPhase,
      fromStatusId: change.fromStatusId,
      toStatusId: change.toStatusId,
      source: change.source,
      cause: change.cause,
      actorId: change.actorMemberId === null ? null : pseudonymiser.person(change.actorMemberId),
      why: scrubUnless(
        isGone(change.whyMessageId) || Array.some(change.evidenceMessageIds, isGone),
        change.why,
      ),
      whyMessageId: isGone(change.whyMessageId) ? DELETED : change.whyMessageId,
      evidenceMessageIds: redactIds(context.gone, change.evidenceMessageIds),
      waitingOn: Array.map(change.waitingOnMemberIds, pseudonymiser.person),
      waitingOnRoom: change.waitingOnRoom,
      cardTaskRequestKey: change.cardTaskRequestKey,
      cardTask: change.cardTask,
      confidence: change.confidence,
      promptVersion: change.promptVersion,
      rulesVersion: change.rulesVersion,
      evidenceAt: change.evidenceAt.toISOString(),
      createdAt: change.createdAt.toISOString(),
      cardAtExport: pipe(
        Option.fromNullable(card),
        Option.map((current) => ({
          title: pseudonymiser.text(window, current.titleText),
          titleSource: current.titleSource,
          phase: current.phase,
          circleStatusId: current.circleStatusId,
          phaseSource: current.phaseSource,
          whereStands: scrub(current.whereStands),
          waitingWhy: scrub(current.waitingWhy),
          waitingOnRoom: current.waitingOnRoom,
          agreedStatement: scrubUnless(
            isGone(current.agreedMessageId) || Array.some(current.agreedEvidenceMessageIds, isGone),
            current.agreedStatement,
          ),
          agreedMessageId: isGone(current.agreedMessageId) ? DELETED : current.agreedMessageId,
          agreedEvidenceMessageIds: redactIds(context.gone, current.agreedEvidenceMessageIds),
          agreedAt: isoOrNull(current.agreedAt),
          openQuestions: pseudonymiser.json(
            window,
            redactJson(context.gone, current.openQuestions),
          ),
          lastMessageAt: current.lastMessageAt.toISOString(),
          revision: current.revision,
        })),
        Option.getOrNull,
      ),
      window,
    };
  });
});
