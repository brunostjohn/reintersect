import type { StoryReadContent } from "#stories/write/loopTypes";
import type { DistillStory, StoriesContentOptions } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option } from "effect";
import { hasDiscordContent, NO_READ_CONTENT } from "#stories/write/discordContent";

const CITED_KINDS = ["conversation", "chatMessage", "decision"];

export const loadStoriesContent = Effect.fn("stories.distill.storiesContent")(function* ({
  organizationId,
  storyIds,
}: StoriesContentOptions) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(storyIds)) return NO_READ_CONTENT;

  const sources = yield* db.storySource.findMany({
    where: { storyId: { in: [...storyIds] }, organizationId },
    select: { postId: true, decisionId: true },
  });
  const citations = yield* db.storyCitation.findMany({
    where: { storyId: { in: [...storyIds] }, organizationId, refKind: { in: CITED_KINDS } },
    select: { refKind: true, refId: true },
  });

  const citedOf = (refKind: string) =>
    Array.filterMap(citations, (citation) =>
      Option.liftPredicate(citation.refId, () => citation.refKind === refKind),
    );

  return {
    postIds: Array.dedupe([
      ...Array.filterMap(sources, ({ postId }) => Option.fromNullable(postId)),
      ...citedOf("conversation"),
    ]),
    messageIds: Array.dedupe(citedOf("chatMessage")),
    decisionIds: Array.dedupe([
      ...Array.filterMap(sources, ({ decisionId }) => Option.fromNullable(decisionId)),
      ...citedOf("decision"),
    ]),
  } satisfies StoryReadContent;
});

export const storyHasDiscordContent = Effect.fn("stories.distill.discordContent")(function* ({
  organizationId,
  storyId,
}: DistillStory) {
  const content = yield* loadStoriesContent({ organizationId, storyIds: [storyId] });

  return yield* hasDiscordContent(content);
});
