import type { StoryNodeJson, StoryPassageAnchor } from "@reintersect/tiptap/isomorphic/story/attrs";
import type {
  AnchoredRow,
  PassageAnchorFate,
  PassageAnchorScrub,
  ScrubPassageAnchorsOptions,
} from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { StoryBlockIdSchema } from "@reintersect/story-doc";
import {
  STORY_BLOCK_ID_ATTR,
  StoryPassageAnchorSchema,
} from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, Effect, HashMap, Option, Schema } from "effect";
import { storyBlockText } from "#stories/edits/text";

const NO_ANCHORS = {
  reactionsDropped: 0,
  reactionsNarrowed: 0,
  runsCleared: 0,
  runsNarrowed: 0,
} satisfies PassageAnchorScrub;

const blockNodes = (node: StoryNodeJson): ReadonlyArray<readonly [string, StoryNodeJson]> => [
  ...Option.toArray(
    Option.map(
      Schema.decodeUnknownOption(StoryBlockIdSchema)(node.attrs?.[STORY_BLOCK_ID_ATTR]),
      (blockId) => [blockId, node] as const,
    ),
  ),
  ...Array.flatMap(node.content ?? [], blockNodes),
];

const purgedBlockTexts = (nodes: ReadonlyArray<StoryNodeJson>) =>
  HashMap.fromIterable(
    Array.map(
      Array.flatMap(nodes, blockNodes),
      ([blockId, node]) => [blockId, Option.getOrElse(storyBlockText(node), () => "")] as const,
    ),
  );

const passageAnchorFate = (
  after: HashMap.HashMap<string, string>,
  anchor: StoryPassageAnchor,
): PassageAnchorFate => {
  const text = HashMap.get(after, anchor.blockId);
  const withContext = `${anchor.prefix}${anchor.exact}${anchor.suffix}`;

  if (!Option.exists(text, (each) => each.includes(anchor.exact))) return "gone";
  if (Option.exists(text, (each) => each.includes(withContext))) return "kept";

  return "contextLost";
};

const fatesOf = (rows: ReadonlyArray<AnchoredRow>, after: HashMap.HashMap<string, string>) =>
  Array.filterMap(rows, ({ id, anchor }) =>
    Option.map(Schema.decodeUnknownOption(StoryPassageAnchorSchema)(anchor), (passage) => ({
      id,
      fate: passageAnchorFate(after, passage),
    })),
  );

const idsMeeting = (
  fates: ReadonlyArray<{ readonly id: string; readonly fate: PassageAnchorFate }>,
  wanted: PassageAnchorFate,
) => Array.filterMap(fates, ({ id, fate }) => Option.liftPredicate(id, () => fate === wanted));

export const scrubPurgedPassageAnchors = Effect.fn("stories.purge.passageAnchors")(function* ({
  storyId,
  result,
}: ScrubPassageAnchorsOptions) {
  const db = yield* PrismaService;

  const before = purgedBlockTexts(result.before);
  const after = purgedBlockTexts(result.after);
  const changed = Array.filterMap(Array.fromIterable(before), ([blockId, text]) =>
    Option.liftPredicate(blockId, () => !Option.contains(HashMap.get(after, blockId), text)),
  );

  if (!Array.isNonEmptyReadonlyArray(changed)) return NO_ANCHORS;

  const where = {
    storyId,
    OR: Array.map(changed, (blockId) => ({ anchor: { path: ["blockId"], equals: blockId } })),
  };
  const reactions = fatesOf(
    yield* db.storyReaction.findMany({ where, select: { id: true, anchor: true } }),
    after,
  );
  const runs = fatesOf(
    yield* db.storyAgentRun.findMany({ where, select: { id: true, anchor: true } }),
    after,
  );

  const goneReactions = idsMeeting(reactions, "gone");
  const narrowedReactions = idsMeeting(reactions, "contextLost");
  const goneRuns = idsMeeting(runs, "gone");
  const narrowedRuns = idsMeeting(runs, "contextLost");

  yield* db.storyReaction
    .deleteMany({ where: { id: { in: goneReactions } } })
    .pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(goneReactions)));
  yield* db
    .$executeRaw(Prisma.sql`
      UPDATE "StoryReaction"
      SET "anchor" = "anchor" || '{"prefix": "", "suffix": ""}'::jsonb
      WHERE "id" = ANY(${narrowedReactions}::text[])
    `)
    .pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(narrowedReactions)));
  yield* db
    .$executeRaw(Prisma.sql`
      UPDATE "StoryAgentRun"
      SET "anchor" = "anchor" || '{"exact": "", "prefix": "", "suffix": ""}'::jsonb,
        "updatedAt" = (now() AT TIME ZONE 'UTC')
      WHERE "id" = ANY(${goneRuns}::text[])
    `)
    .pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(goneRuns)));
  yield* db
    .$executeRaw(Prisma.sql`
      UPDATE "StoryAgentRun"
      SET "anchor" = "anchor" || '{"prefix": "", "suffix": ""}'::jsonb,
        "updatedAt" = (now() AT TIME ZONE 'UTC')
      WHERE "id" = ANY(${narrowedRuns}::text[])
    `)
    .pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(narrowedRuns)));

  const scrubbed = {
    reactionsDropped: goneReactions.length,
    reactionsNarrowed: narrowedReactions.length,
    runsCleared: goneRuns.length,
    runsNarrowed: narrowedRuns.length,
  } satisfies PassageAnchorScrub;

  yield* Effect.annotateCurrentSpan({
    "story.id": storyId,
    "stories.purge.anchor_blocks": changed.length,
    "stories.purge.reactions_dropped": scrubbed.reactionsDropped,
    "stories.purge.reactions_narrowed": scrubbed.reactionsNarrowed,
    "stories.purge.runs_cleared": scrubbed.runsCleared,
    "stories.purge.runs_narrowed": scrubbed.runsNarrowed,
  });

  return scrubbed;
});
