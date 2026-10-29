import type { Tool } from "@effect/ai";
import type { EffectToolFn } from "@reintersect/effect/ai";
import type { ReadStory } from "#ai/tools/readStory";
import type {
  StoryCollabDecodeError,
  StoryCollabNotConfiguredError,
  StoryCollabRejectedError,
  StoryCollabUnavailableError,
} from "#stories/collab/errors";
import { PrismaService } from "@reintersect/database";
import { CurrentUser } from "@reintersect/effect/services";
import { convertToMarkdown } from "@reintersect/tiptap/server";
import { Effect, HashSet, Option, Schema } from "effect";
import { withSafeToolFailure } from "#ai/tools/lib";
import {
  readableStoriesWhere,
  STORY_AUDIENCE_SELECT,
  sharedChatReaders,
  storiesEveryReaderCanRead,
  storyGatesFor,
} from "#ai/tools/stories/access";
import { citedSources, footnotedMarkdown, footnoteStory } from "#ai/tools/stories/footnotes";
import { sourceLinks, storyPermalink } from "#ai/tools/stories/links";
import { StoryCollabClient } from "#stories/collab/client";

const NOT_AVAILABLE_MESSAGE =
  "That story isn't available here. It may have been merged, dismissed or removed, or not everyone in this conversation can read it. Use GetStories to find one.";

const READ_UNAVAILABLE_MESSAGE = "Couldn't read that story right now.";

export class StoryNotAvailableError extends Schema.TaggedError<StoryNotAvailableError>()(
  "StoryNotAvailableError",
  { message: Schema.String },
) {}

export class StoryReadUnavailableError extends Schema.TaggedError<StoryReadUnavailableError>()(
  "StoryReadUnavailableError",
  { message: Schema.String },
) {}

const notAvailable = () =>
  Effect.fail(new StoryNotAvailableError({ message: NOT_AVAILABLE_MESSAGE }));

type StoryCollabReadFailure =
  | StoryCollabUnavailableError
  | StoryCollabNotConfiguredError
  | StoryCollabRejectedError
  | StoryCollabDecodeError;

const readUnavailable = (error: StoryCollabReadFailure) =>
  Effect.logError("Story read failed for an agent tool", { cause: error }).pipe(
    Effect.zipRight(
      Effect.fail(new StoryReadUnavailableError({ message: READ_UNAVAILABLE_MESSAGE })),
    ),
  );

export const ReadStoryLive = Effect.fn("ai.ReadStoryLive")(function* ({
  storyId,
}: Tool.Parameters<typeof ReadStory>): EffectToolFn<typeof ReadStory> {
  const db = yield* PrismaService;
  const collab = yield* StoryCollabClient;
  const currentUser = yield* CurrentUser;

  const readable = yield* withSafeToolFailure(readableStoriesWhere);
  const chatReaders = yield* sharedChatReaders;

  const story = yield* withSafeToolFailure(
    db.story.findFirst({
      where: { AND: [readable, { id: storyId }] },
      select: STORY_AUDIENCE_SELECT,
    }),
  ).pipe(
    Effect.andThen(Option.fromNullable),
    Effect.catchTag("NoSuchElementException", notAvailable),
  );
  const everyReaderIds = yield* Effect.transposeMapOption(chatReaders, (readers) =>
    storiesEveryReaderCanRead({ organizationId: currentUser.orgId, readers, rows: [story] }),
  ).pipe(withSafeToolFailure);

  if (!Option.match(everyReaderIds, { onNone: () => true, onSome: HashSet.has(storyId) }))
    return yield* notAvailable();

  const gates = yield* withSafeToolFailure(storyGatesFor(storyId));
  const read = yield* collab.read({ storyId, request: { gates } }).pipe(
    Effect.catchTags({
      StoryCollabNotFoundError: notAvailable,
      StoryCollabUnavailableError: readUnavailable,
      StoryCollabNotConfiguredError: readUnavailable,
      StoryCollabRejectedError: readUnavailable,
      StoryCollabDecodeError: readUnavailable,
    }),
  );
  const sources = citedSources(read.doc);
  const links = yield* withSafeToolFailure(sourceLinks(sources));
  const { doc, footnotes } = footnoteStory({ doc: read.doc, sources, links });
  const markdown = yield* withSafeToolFailure(convertToMarkdown("story", doc));

  yield* Effect.annotateCurrentSpan({
    "story.id": storyId,
    "story.read.gate_count": gates.length,
    "story.read.footnote_count": footnotes.length,
    "story.read.dropped_source_count": sources.length - footnotes.length,
    "story.read.shared_chat": Option.isSome(chatReaders),
  });

  return {
    storyId,
    url: storyPermalink(storyId),
    markdown: footnotedMarkdown(markdown, footnotes),
  };
});
