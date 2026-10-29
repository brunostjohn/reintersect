import type { StoryReadContent, StoryReadFacts } from "#stories/write/loopTypes";
import { PrismaService } from "@reintersect/database";
import { conversationSourceKey } from "@reintersect/effect/schema";
import { Array, Effect, Option } from "effect";
import { conversationsHaveDiscordContent, messagesHaveDiscordContent } from "#ai/discordPrivacy";

const CONVERSATION_SOURCE_PREFIX = conversationSourceKey("");

const MESSAGE_PROVENANCE_KINDS: ReadonlyArray<string> = ["reply", "chat_message"];

export const NO_READ_CONTENT: StoryReadContent = { postIds: [], messageIds: [], decisionIds: [] };

export const evidenceContent = (
  entries: Iterable<Pick<StoryReadFacts, "provenance" | "sourceKey">>,
) => {
  const listed = Array.fromIterable(entries);
  const refsOf = (matches: (kind: string) => boolean) =>
    Array.filterMap(listed, ({ provenance }) =>
      Option.liftPredicate(provenance.ref, () => matches(provenance.kind)),
    );

  return {
    postIds: Array.dedupe([
      ...refsOf((kind) => kind === "post"),
      ...Array.filterMap(listed, ({ sourceKey }) =>
        Option.map(
          Option.liftPredicate(sourceKey, (key) => key.startsWith(CONVERSATION_SOURCE_PREFIX)),
          (key) => key.slice(CONVERSATION_SOURCE_PREFIX.length),
        ),
      ),
    ]),
    messageIds: Array.dedupe(refsOf((kind) => Array.contains(MESSAGE_PROVENANCE_KINDS, kind))),
    decisionIds: Array.dedupe(refsOf((kind) => kind === "decision")),
  };
};

export const hasDiscordContent = Effect.fn("stories.write.discordContent")(function* ({
  postIds,
  messageIds,
  decisionIds,
}: StoryReadContent) {
  const db = yield* PrismaService;

  const decisions = Array.isNonEmptyReadonlyArray(decisionIds)
    ? yield* db.teamMessageBoardPostDecision.findMany({
        where: { id: { in: Array.dedupe(decisionIds) } },
        select: { postId: true },
      })
    : [];
  const inConversations = yield* conversationsHaveDiscordContent([
    ...postIds,
    ...Array.map(decisions, ({ postId }) => postId),
  ]);

  return yield* Effect.if(inConversations, {
    onTrue: () => Effect.succeed(true),
    onFalse: () => messagesHaveDiscordContent(messageIds),
  });
});
