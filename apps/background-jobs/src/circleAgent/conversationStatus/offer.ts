import type { CircleAgentTrigger } from "@reintersect/database/generatedClient";
import type { CircleAgentContext } from "#circleAgent/contextTypes";
import type { ConversationStatusTurn } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Effect, Either, Option } from "effect";
import { allowsWrite, circleAgentModeTraits } from "#circleAgent/modes";
import { openCircle } from "#circleChat/place/circle";
import { requestHasThreadReplies } from "./filing.ts";

interface ConversationStatusOfferOptions {
  readonly mode: CircleAgentTrigger;
  readonly context: Pick<
    CircleAgentContext,
    "conversation" | "audience" | "toolConversation" | "source"
  >;
}

const activeCircleStatuses = Effect.fn("circleAgent.conversationStatus.statuses")(function* (
  circleId: string,
) {
  const db = yield* PrismaService;

  return yield* db.circleStatus.findMany({
    where: { teamId: circleId, state: "active" },
    orderBy: [{ position: "asc" }, { createdAt: "asc" }],
    select: { id: true, label: true, phase: true },
  });
});

export const conversationStatusOffer = Effect.fn("circleAgent.conversationStatus.offer")(
  function* ({ mode, context }: ConversationStatusOfferOptions) {
    const { circle } = context.conversation;
    const { connectedCircle } = context.toolConversation.memory;

    if (!allowsWrite(circleAgentModeTraits(mode), "status") || circle.external || connectedCircle) {
      return Option.none<ConversationStatusTurn>();
    }

    const chat = yield* openCircle(circle.id, { work: "local" });

    if (Either.isLeft(chat) || chat.right.connected || chat.right.external) {
      return Option.none<ConversationStatusTurn>();
    }

    const [statuses, requestMovable] = yield* Effect.all(
      [
        activeCircleStatuses(circle.id),
        Option.match(context.source.replyId, {
          onNone: () => Effect.succeed(false),
          onSome: (replyId) => requestHasThreadReplies(replyId).pipe(Effect.map((has) => !has)),
        }),
      ],
      { concurrency: "unbounded" },
    );

    yield* Effect.annotateCurrentSpan({
      "circle_agent.circle_id": circle.id,
      "circle_agent.custom_status_count": statuses.length,
      "circle_agent.request_movable": requestMovable,
    });

    return Option.some<ConversationStatusTurn>({
      organizationId: chat.right.organizationId,
      circleId: circle.id,
      postId: context.audience.sourcePostId,
      allowedCircleIds: context.audience.allowedCircleIds,
      statuses,
      requestMovable,
    });
  },
);
