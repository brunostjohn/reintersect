import type { JSONContent } from "@tiptap/core";
import type {
  AgentMessageInput,
  AgentMessageReplyScope,
  AgentMessageReplyTarget,
} from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, HashMap, Option, pipe } from "effect";
import { actorLabel, personLabel } from "#ai/execute/text";
import { Audience, pairMessageWhere } from "#ai/tools/audience";
import { REPLY_TARGET_SELECT, visibleReplyTarget } from "#ai/tools/conversationReplies";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";
import { excerptText } from "./render.ts";

const REINTERSECT_AUTHOR = "Reintersect";

const targetIdsOf = (rows: ReadonlyArray<AgentMessageInput>, direct: boolean) =>
  pipe(
    rows,
    Array.filter(({ origin }) => (origin === "direct") === direct),
    Array.filterMap(({ replyToMessageId }) => Option.fromNullable(replyToMessageId)),
    Array.dedupe,
  );

interface LoadReplyTargetsOptions {
  readonly rows: ReadonlyArray<AgentMessageInput>;
  readonly audience: Audience;
  readonly scope: AgentMessageReplyScope;
}

export const loadReplyTargets = Effect.fn("ai.agentMessages.replyTargets")(function* ({
  rows,
  audience,
  scope,
}: LoadReplyTargetsOptions) {
  const db = yield* PrismaService;

  const circleIds = targetIdsOf(rows, false);
  const directIds = targetIdsOf(rows, true);
  const pair = Option.filter(Option.liftPredicate(audience, Audience.$is("Pair")), () =>
    Array.isNonEmptyReadonlyArray(directIds),
  );
  const circleTargets = Effect.if(Array.isNonEmptyReadonlyArray(circleIds), {
    onTrue: () =>
      db.teamMessageBoardPostComment.findMany({
        where: { ...PUBLISHED_COMMENT, id: { in: circleIds } },
        select: REPLY_TARGET_SELECT,
      }),
    onFalse: () => Effect.succeed([]),
  });
  const directTargets = Option.match(pair, {
    onNone: () => Effect.succeed([]),
    onSome: ({ memberIds }) =>
      db.memberChatMessage.findMany({
        where: { id: { in: directIds }, ...pairMessageWhere({ memberIds }) },
        select: {
          id: true,
          kind: true,
          content: true,
          fromMember: { select: { user: { select: { firstName: true, lastName: true } } } },
        },
      }),
  });
  const [circleRows, directRows] = yield* Effect.all([circleTargets, directTargets], {
    concurrency: 2,
  });

  return HashMap.fromIterable([
    ...Array.filterMap(circleRows, (target) =>
      Option.map(
        visibleReplyTarget({
          circleId: scope.circleId,
          sharedOnly: scope.sharedOnly,
          target,
        }),
        ({ id, author, content }) =>
          [
            id,
            {
              id,
              authorName: actorLabel(author),
              excerpt: excerptText(content as JSONContent),
            } satisfies AgentMessageReplyTarget,
          ] as const,
      ),
    ),
    ...Array.map(
      directRows,
      ({ id, kind, content, fromMember }) =>
        [
          id,
          {
            id,
            authorName: kind === "agent" ? REINTERSECT_AUTHOR : personLabel(fromMember.user),
            excerpt: excerptText(content as JSONContent),
          } satisfies AgentMessageReplyTarget,
        ] as const,
    ),
  ]);
});
