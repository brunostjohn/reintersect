import type { FeedContext, PageRequest } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { decodeUlidTime } from "@reintersect/database/ulid";
import { Array, Effect, Option } from "effect";
import { START_CURSOR } from "./layout.ts";
import { pseudonymiserFor } from "./pseudonymise.ts";
import { inIdOrder, windowOf } from "./records.ts";
import { DELETED } from "./redact.ts";
import { eligibleCircle, keyed, keysetPage, liveConversation, pageRows } from "./scope.ts";

const EVENT_KEYSET = {
  id: Prisma.sql`event."id"`,
  at: Prisma.sql`${START_CURSOR.at}::timestamp(3)`,
};

export const eventPageRows = (request: PageRequest) =>
  pageRows(Prisma.sql`
    SELECT ${keyed(EVENT_KEYSET)}
    FROM "TeamMessageBoardPostEvent" AS event
    JOIN "ConversationCard" AS card ON card."id" = event."rootPostId"
    JOIN "Team" AS circle ON circle."id" = card."teamId"
    WHERE event."kind"::text <> 'reply'
      AND event."id" ~ '^[0-9A-HJKMNP-TV-Z]{26}$'
      AND event."id" COLLATE "C" < ${request.settleKey}
      AND ${eligibleCircle(request.scope)}
      AND ${liveConversation(request.scope, Prisma.sql`event."rootPostId"`)}
      ${keysetPage(EVENT_KEYSET, request)}
  `);

const EVENT_SELECT = {
  id: true,
  kind: true,
  rootPostId: true,
  sourcePostId: true,
  decisionId: true,
  agentConversationId: true,
  callId: true,
  callTopicIndex: true,
  actorMemberId: true,
  actorId: true,
  rootPost: { select: { teamId: true } },
} satisfies Prisma.TeamMessageBoardPostEventSelect;

export const eventRecords = Effect.fn("circleChat.export.eventRecords")(function* (
  ids: ReadonlyArray<string>,
  context: FeedContext,
) {
  const db = yield* PrismaService;

  const rows = inIdOrder(
    ids,
    yield* db.teamMessageBoardPostEvent.findMany({
      where: { id: { in: [...ids] } },
      select: EVENT_SELECT,
    }),
  );
  const pseudonymiser = pseudonymiserFor(context, []);

  return Array.map(rows, (event) => {
    const at = new Date(decodeUlidTime(event.id));

    return {
      id: event.id,
      circleId: event.rootPost.teamId,
      conversationId: event.rootPostId,
      kind: event.kind,
      at: at.toISOString(),
      sourceConversationId:
        event.sourcePostId !== null && context.gone.has(event.sourcePostId)
          ? DELETED
          : event.sourcePostId,
      decisionId: event.decisionId,
      agentConversationId: event.agentConversationId,
      callId: event.callId,
      callTopicIndex: event.callTopicIndex,
      actorId: Option.getOrNull(
        Option.map(
          Option.orElse(Option.fromNullable(event.actorMemberId), () =>
            Option.fromNullable(event.actorId),
          ),
          pseudonymiser.person,
        ),
      ),
      window: windowOf(event.rootPost.teamId, at),
    };
  });
});
