import type {
  StoryReadContentOptions,
  StoryReadFactsBundle,
  StoryReadScope,
  StoryReadStoryFacts,
} from "#stories/write/loopTypes";
import type { ReadLoadOptions } from "#stories/write/readLoaders";
import type { ApplyReadOptions } from "#stories/write/readRecords";
import { PrismaService } from "@reintersect/database";
import { StoryAudience } from "@reintersect/effect/schema";
import { Array, Effect, HashMap, Option, Schema } from "effect";
import { audienceOf } from "#stories/assign/candidates";
import { NO_READ_CONTENT } from "#stories/write/discordContent";
import { decodeRead, EMPTY_READ_FACTS, UNREADABLE_READ } from "#stories/write/readRecords";

export const OWN_STORY_READ = {
  note: "This is the story you're writing, and its blocks are already in <blocks>. Read another story to see how it relates to this one.",
};

const ListedStory = Schema.Struct({ storyId: Schema.String });

const StoryListOutput = Schema.Struct({ stories: Schema.Array(Schema.Unknown) });

const StoryReadInput = Schema.Struct({ storyId: Schema.String });

const StoryReadOutput = Schema.Struct({ storyId: Schema.String, markdown: Schema.String });

const listedStoryId = (listed: unknown) =>
  Option.map(decodeRead(ListedStory)(listed), ({ storyId }) => storyId);

const listedStoryIds = (output: unknown) =>
  Option.match(decodeRead(StoryListOutput)(output), {
    onNone: () => Array.empty<string>(),
    onSome: ({ stories }) => Array.filterMap(stories, listedStoryId),
  });

interface LoadStoryFactsOptions {
  readonly organizationId: string;
  readonly writingStoryId: string;
  readonly ids: ReadonlyArray<string>;
}

const loadStoryFacts = Effect.fn("stories.write.read.storyFacts")(function* ({
  organizationId,
  writingStoryId,
  ids,
}: LoadStoryFactsOptions) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(ids)) return HashMap.empty<string, StoryReadStoryFacts>();

  const rows = yield* db.story.findMany({
    where: { id: { in: Array.dedupe(ids) }, organizationId },
    select: {
      id: true,
      audienceKind: true,
      audienceTeamId: true,
      audiencePairAId: true,
      audiencePairBId: true,
      audienceAgentConversationId: true,
      audienceMemberId: true,
      sources: {
        where: { state: "active", kind: { in: ["conversation", "decision"] } },
        select: { postId: true, decisionId: true },
      },
    },
  });

  return HashMap.fromIterable(
    Array.filterMap(rows, (row) =>
      Option.map(audienceOf(row), (audience): readonly [string, StoryReadStoryFacts] => [
        row.id,
        {
          gate: StoryAudience.$match(audience, {
            Workspace: () => null,
            Gated: ({ gate }) => gate,
          }),
          writing: row.id === writingStoryId,
          postIds: Array.filterMap(row.sources, ({ postId }) => Option.fromNullable(postId)),
          decisionIds: Array.filterMap(row.sources, ({ decisionId }) =>
            Option.fromNullable(decisionId),
          ),
        },
      ]),
    ),
  );
});

export interface StoryReadLoadOptions extends ReadLoadOptions {
  readonly writingStoryId: string;
}

export const loadStoryListFacts = Effect.fn("stories.write.read.storyListFacts")(function* ({
  organizationId,
  writingStoryId,
  read,
}: StoryReadLoadOptions) {
  const stories = yield* loadStoryFacts({
    organizationId,
    writingStoryId,
    ids: listedStoryIds(read.output),
  });

  return { ...EMPTY_READ_FACTS, stories } satisfies StoryReadFactsBundle;
});

export const loadStoryReadFacts = Effect.fn("stories.write.read.storyReadFacts")(function* ({
  organizationId,
  writingStoryId,
  read,
}: StoryReadLoadOptions) {
  const stories = yield* loadStoryFacts({
    organizationId,
    writingStoryId,
    ids: Option.toArray(
      Option.map(decodeRead(StoryReadInput)(read.input), (input) => input.storyId),
    ),
  });

  return { ...EMPTY_READ_FACTS, stories } satisfies StoryReadFactsBundle;
});

const siblingShown = (facts: StoryReadFactsBundle, scope: StoryReadScope, storyId: string) =>
  Option.exists(
    HashMap.get(facts.stories, storyId),
    ({ gate, writing }) => !writing && scope.covered(gate),
  );

export const applyStoryList = ({ output, facts, scope }: ApplyReadOptions) =>
  Effect.succeed(
    Option.match(decodeRead(StoryListOutput)(output), {
      onNone: () => UNREADABLE_READ,
      onSome: (list) => ({
        ...list,
        stories: Array.filter(list.stories, (listed) =>
          Option.exists(listedStoryId(listed), (storyId) => siblingShown(facts, scope, storyId)),
        ),
      }),
    }),
  );

export const applyStoryRead = ({ output, facts, scope }: ApplyReadOptions) =>
  Effect.succeed(
    Option.match(decodeRead(StoryReadOutput)(output), {
      onNone: () => UNREADABLE_READ,
      onSome: (read) =>
        Option.match(HashMap.get(facts.stories, read.storyId), {
          onNone: () => UNREADABLE_READ,
          onSome: ({ gate, writing }) => {
            if (writing) return OWN_STORY_READ;

            return scope.covered(gate) ? read : UNREADABLE_READ;
          },
        }),
    }),
  );

const storiesContent = (facts: StoryReadFactsBundle, storyIds: ReadonlyArray<string>) => {
  const shown = Array.filterMap(storyIds, (storyId) => HashMap.get(facts.stories, storyId));

  return {
    ...NO_READ_CONTENT,
    postIds: Array.dedupe(Array.flatMap(shown, ({ postIds }) => postIds)),
    decisionIds: Array.dedupe(Array.flatMap(shown, ({ decisionIds }) => decisionIds)),
  };
};

export const storyListContent = ({ output, facts }: StoryReadContentOptions) =>
  storiesContent(facts, listedStoryIds(output));

export const storyReadContent = ({ output, facts }: StoryReadContentOptions) =>
  storiesContent(
    facts,
    Option.toArray(Option.map(decodeRead(StoryReadOutput)(output), ({ storyId }) => storyId)),
  );
