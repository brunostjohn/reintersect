import type { CircleAgentEvalStory } from "#evals/circleAgent/sceneSchemas";
import type { CircleAgentEvalInput } from "#evals/circleAgent/types";
import { Array, Option, pipe, Schema, String } from "effect";
import {
  byLatestActivity,
  evalStoryUrl,
  readableInRoom,
  sourcedBy,
} from "#evals/circleAgent/stories";
import { STORY_PHASE_LABELS } from "#stories/write/renderEvidence";

const GetStoriesArgs = Schema.Struct({
  query: Schema.optional(Schema.String),
  phase: Schema.optional(Schema.String),
  conversationId: Schema.optional(Schema.String),
});

const ReadStoryArgs = Schema.Struct({ storyId: Schema.String });

const matchesQuery = (story: CircleAgentEvalStory, query: string) =>
  Array.some([story.title, story.whereStands ?? ""], (text) =>
    String.toLowerCase(text).includes(String.toLowerCase(query)),
  );

const headlineOf = ({ emoji, title }: CircleAgentEvalStory) =>
  Array.join([...Option.toArray(Option.fromNullable(emoji)), title], " ");

const listedStory = (story: CircleAgentEvalStory) => ({
  storyId: story.id,
  emoji: story.emoji ?? null,
  title: story.title,
  phase: story.phase,
  waitingOn: Array.empty<string>(),
  whereStands: story.whereStands ?? null,
  lastActivityAt: story.lastActivity,
  url: evalStoryUrl(story.id),
});

export const simulateGetStories = (input: CircleAgentEvalInput, args: unknown) => {
  const readable = Array.filter(input.stories, readableInRoom);
  const listed = Option.match(Schema.decodeUnknownOption(GetStoriesArgs)(args), {
    onNone: () => readable,
    onSome: ({ query, phase, conversationId }) =>
      Array.filter(
        readable,
        (story) =>
          (query === undefined || matchesQuery(story, query)) &&
          (phase === undefined || story.phase === phase) &&
          (conversationId === undefined ||
            sourcedBy({ story, postId: conversationId, ungatedOnly: false })),
      ),
  });

  return {
    stories: pipe(listed, Array.sort(byLatestActivity), Array.map(listedStory)),
    hasMore: false,
  };
};

export const simulateReadStory = (input: CircleAgentEvalInput, args: unknown) =>
  pipe(
    Schema.decodeUnknownOption(ReadStoryArgs)(args),
    Option.flatMap(({ storyId }) =>
      Array.findFirst(input.stories, (story) => story.id === storyId && readableInRoom(story)),
    ),
    Option.map((story) => ({
      storyId: story.id,
      url: evalStoryUrl(story.id),
      markdown: Array.join(
        [
          `# ${headlineOf(story)}`,
          `${STORY_PHASE_LABELS[story.phase]}.`,
          ...Option.toArray(Option.fromNullable(story.whereStands)),
        ],
        "\n\n",
      ),
    })),
  );
