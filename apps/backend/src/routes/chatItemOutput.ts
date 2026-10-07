import type { ActivitySession, Prisma } from "@reintersect/database";
import { HttpServerResponse } from "@effect/platform";
import { agentConversationAccessibleBy, PrismaService } from "@reintersect/database";
import { NotFoundError } from "@reintersect/effect/errors";
import { Effect, Option } from "effect";
import { CurrentPaid } from "#middleware/paid/definition";

const PRIVATE_HEADERS = { "Cache-Control": "private, no-store" };

const transcriptReadableBy = (
  session: ActivitySession,
): Prisma.MemberAgentConversationWhereInput => ({
  deletedAt: null,
  OR: [agentConversationAccessibleBy(session), { parent: agentConversationAccessibleBy(session) }],
});

interface AgentItemOutputOptions {
  readonly conversationId: string;
  readonly itemId: string;
}

export const agentItemOutput = Effect.fn("chat.agentItemOutput")(function* ({
  conversationId,
  itemId,
}: AgentItemOutputOptions) {
  const db = yield* PrismaService;
  const { member, org, user } = yield* CurrentPaid;

  yield* Effect.annotateCurrentSpan({
    "gen_ai.conversation.id": conversationId,
    "transcript.item_id": itemId,
  });

  const stored = yield* db.memberAgentConversationAssistantItemOutput
    .findFirst({
      where: {
        itemId,
        conversationId,
        conversation: transcriptReadableBy({
          memberId: member.id,
          orgId: org.id,
          userId: user.id,
        }),
      },
      select: { output: true },
    })
    .pipe(
      Effect.catchTag("PrismaConnectionError", (error) => Effect.die(error)),
      Effect.andThen(Option.fromNullable),
      Effect.catchTag(
        "NoSuchElementException",
        () => new NotFoundError({ message: "Output not found" }),
      ),
    );

  return HttpServerResponse.unsafeJson({ output: stored.output }, { headers: PRIVATE_HEADERS });
});
