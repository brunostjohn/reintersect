import { Tool } from "@effect/ai";
import { PrismaService } from "@reintersect/database";
import { InvocationStatus } from "@reintersect/effect/ai";
import { STORY_PHASES, StoryPhaseSchema } from "@reintersect/effect/schema";
import { CurrentUser } from "@reintersect/effect/services";
import { Schema } from "effect";
import { GET_STORIES_PAGE_SIZE, InvalidGetStoriesCursorError } from "#ai/tools/getStoriesLive";
import { EntityId, optionalArgument, ToolExecutionFailedError } from "#ai/tools/lib";

export { GetStoriesLive, InvalidGetStoriesCursorError } from "#ai/tools/getStoriesLive";

const QUERY_MAX_CHARS = 200;

export const GetStories = Tool.make("GetStories", {
  parameters: {
    query: optionalArgument(
      Schema.Trim.pipe(Schema.nonEmptyString(), Schema.maxLength(QUERY_MAX_CHARS)),
      "Optional words to match in a story's title or in where it stands, such as a project or customer name. Leave it out to list every story.",
    ),
    phase: Schema.optional(
      StoryPhaseSchema.pipe(
        Schema.annotations({
          description: `Optional phase to keep: ${STORY_PHASES.join(", ")}. Leave it out to include every phase.`,
        }),
      ),
    ),
    conversationId: optionalArgument(
      EntityId,
      "Optional circle conversation or agent chat ID. Returns only the stories that conversation is part of.",
    ),
    cursor: optionalArgument(
      EntityId,
      "The nextCursor from the previous GetStories call with the same filters. Leave it out for the first page.",
    ),
    limit: Schema.optional(
      Schema.Int.pipe(
        Schema.between(1, GET_STORIES_PAGE_SIZE),
        Schema.annotations({
          description: `How many stories to return, 1 to ${GET_STORIES_PAGE_SIZE}. Defaults to ${GET_STORIES_PAGE_SIZE}.`,
        }),
      ),
    ),
  },
  description:
    "List stories: the running accounts Reintersect keeps of a piece of work as it moves across conversations, calls and Decisions. Each row gives the phase, who a waiting story waits on, outside people included, and one line on where it stands, waiting first, then doing, discussing, quiet and done, most recently active first. Only stories everyone in this conversation can read are listed. Pass conversationId to find the stories a conversation belongs to, or query to match a name. Open one with ReadStory. Don't use it to find a single conversation or message; use GetConversations or SearchReintersect for that.",
  dependencies: [CurrentUser, PrismaService],
  success: Schema.Struct({
    stories: Schema.Array(
      Schema.Struct({
        storyId: Schema.String,
        emoji: Schema.NullOr(Schema.String),
        title: Schema.String,
        phase: StoryPhaseSchema,
        waitingOn: Schema.Array(Schema.String).annotations({
          description:
            "Who the story is waiting on when its phase is waiting, people outside the workspace included; a name ending in (probably) is a guess from a voice memo. Empty otherwise.",
        }),
        whereStands: Schema.NullOr(Schema.String).annotations({
          description: "One line on where the story stands now, or null before it is written.",
        }),
        lastActivityAt: Schema.Date,
        url: Schema.String,
      }),
    ),
    hasMore: Schema.Boolean,
    nextCursor: Schema.optional(Schema.String),
  }),
  failure: Schema.Union(InvalidGetStoriesCursorError, ToolExecutionFailedError),
})
  .annotate(Tool.Title, "Get Stories")
  .annotate(InvocationStatus, {
    invoking: "Loading stories",
    invoked: "Loaded stories",
  })
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);
