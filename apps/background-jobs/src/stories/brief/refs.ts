import type { StoryCitationRef } from "@reintersect/effect/schema";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, HashMap, Match, Option } from "effect";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";
import { whenAny } from "#stories/assign/rows";

export type StoryBriefMessagePosts = HashMap.HashMap<string, string>;

const isConversationMessage = ({ kind }: StoryCitationRef) =>
  kind === "reply" || kind === "chatMessage";

export const linkedRefKey =
  (messagePosts: StoryBriefMessagePosts) =>
  ({ kind, id }: StoryCitationRef) =>
    Match.value(kind).pipe(
      Match.whenOr("conversation", "decision", "call", () => Option.some(`${kind}:${id}`)),
      Match.whenOr("reply", "chatMessage", () =>
        Option.map(HashMap.get(messagePosts, id), (postId) => `conversation:${postId}`),
      ),
      Match.orElse(() => Option.none<string>()),
    );

export interface LoadMessagePostsOptions {
  readonly organizationId: string;
  readonly refs: ReadonlyArray<StoryCitationRef>;
}

export const loadMessagePosts = Effect.fn("stories.brief.loadMessagePosts")(function* ({
  organizationId,
  refs,
}: LoadMessagePostsOptions) {
  const db = yield* PrismaService;

  const ids = Array.dedupe(Array.map(Array.filter(refs, isConversationMessage), ({ id }) => id));
  const rows = yield* whenAny(
    ids,
    db.teamMessageBoardPostComment.findMany({
      where: { ...PUBLISHED_COMMENT, id: { in: ids }, post: { team: { orgId: organizationId } } },
      select: { id: true, postId: true },
    }),
  );

  return HashMap.fromIterable(
    Array.filterMap(rows, ({ id, postId }) =>
      Option.map(Option.fromNullable(postId), (post) => [id, post] as const),
    ),
  );
});
