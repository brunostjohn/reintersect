import { Tool } from "@effect/ai";
import { PrismaService } from "@reintersect/database";
import { InvocationStatus } from "@reintersect/effect/ai";
import { CurrentUser } from "@reintersect/effect/services";
import { Schema } from "effect";
import { EntityId, ToolExecutionFailedError } from "#ai/tools/lib";
import { StoryNotAvailableError, StoryReadUnavailableError } from "#ai/tools/readStoryLive";
import { StoryCollabClient } from "#stories/collab/client";

export {
  ReadStoryLive,
  StoryNotAvailableError,
  StoryReadUnavailableError,
} from "#ai/tools/readStoryLive";

export const ReadStory = Tool.make("ReadStory", {
  parameters: {
    storyId: Schema.propertySignature(EntityId).annotations({
      description: "Story ID from GetStories or from a story link.",
    }),
  },
  description:
    'Read one story as markdown: its title, where it stands now, the body and its history, with [n] marks pointing to the cited messages, calls and Decisions listed under Sources with links. Live sections and message runs show as tags such as <StoryLive kind="decisions" /> and <MessageRun source="..." ids="..." />; open those through ReadConversation or ReadCircleChat when you need the messages. Parts not everyone in this conversation can see are left out, so don\'t guess at them. Use GetStories to find a storyId first; don\'t call this to list or search stories.',
  dependencies: [CurrentUser, PrismaService, StoryCollabClient],
  success: Schema.Struct({
    storyId: Schema.String,
    url: Schema.String,
    markdown: Schema.String.annotations({
      description: "The story as it reads for everyone here, then its numbered sources.",
    }),
  }),
  failure: Schema.Union(
    StoryNotAvailableError,
    StoryReadUnavailableError,
    ToolExecutionFailedError,
  ),
})
  .annotate(Tool.Title, "Read Story")
  .annotate(InvocationStatus, {
    invoking: "Opening a story",
    invoked: "Opened a story",
  })
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);
