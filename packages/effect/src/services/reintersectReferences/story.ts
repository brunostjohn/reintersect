import type { Prisma } from "@reintersect/database";
import type { ReintersectStoryReferenceDetails } from "#schema/externalReferences/reintersectDetails";
import type { ReintersectStoryTarget, ResolveReintersectKindOptions } from "./types";
import { PrismaService, storyAccessibleWhere } from "@reintersect/database";
import { Array, Effect, Option } from "effect";
import { REINTERSECT_REFERENCE_LABELS } from "#schema/connectorResources";
import { bounded, nonEmpty, presentOr, restrictedDetails } from "./shared";

const WHERE_STANDS_LIMIT = 4000;

const EMOJI_LIMIT = 64;

const STORY_GONE = "This story is gone";

const STORY_REFERENCE_SELECT = {
  emoji: true,
  title: true,
  phase: true,
  whereStands: true,
  lastActivityAt: true,
  dismissedAt: true,
  archivedAt: true,
  mergedIntoStoryId: true,
} satisfies Prisma.StorySelect;

export const resolveStoryReference = Effect.fn("ReintersectReferences.resolveStory")(function* ({
  orgId,
  session,
  target,
}: ResolveReintersectKindOptions<ReintersectStoryTarget>) {
  const db = yield* PrismaService;

  const findStory = (id: string) =>
    presentOr(
      db.story.findFirst({
        where: { id, organizationId: orgId },
        select: STORY_REFERENCE_SELECT,
      }),
      STORY_GONE,
    );

  const written = yield* findStory(target.identifier);
  const movedToId = Option.fromNullable(written.mergedIntoStoryId);
  const story = yield* Option.match(movedToId, {
    onNone: () => Effect.succeed(written),
    onSome: findStory,
  });
  const storyIds = [target.identifier, ...Option.toArray(movedToId)];
  const open = yield* Option.match(Option.fromNullable(session), {
    onNone: () => Effect.succeed(true),
    onSome: (viewer) =>
      db.story
        .findMany({
          where: { AND: [{ id: { in: storyIds } }, storyAccessibleWhere(viewer)] },
          select: { id: true },
        })
        .pipe(
          Effect.map((rows) =>
            Array.every(storyIds, (id) => Array.some(rows, (row) => row.id === id)),
          ),
        ),
  });

  if (!open) return restrictedDetails(target);

  return {
    provider: "reintersect",
    kind: "story",
    access: "full",
    identifier: target.identifier,
    url: target.url,
    title: Option.getOrElse(
      Option.map(nonEmpty(story.title), bounded),
      () => REINTERSECT_REFERENCE_LABELS.story,
    ),
    description: null,
    emoji: Option.getOrNull(
      Option.map(nonEmpty(story.emoji), (emoji) => bounded(emoji, EMOJI_LIMIT)),
    ),
    phase: story.phase,
    whereStands: Option.getOrNull(
      Option.map(nonEmpty(story.whereStands), (text) => bounded(text, WHERE_STANDS_LIMIT)),
    ),
    lastActivityAt: story.lastActivityAt.toISOString(),
    dismissed: story.dismissedAt !== null,
    archived: story.archivedAt !== null,
  } satisfies typeof ReintersectStoryReferenceDetails.Type;
});
