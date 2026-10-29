import type { Editor } from "@tiptap/core";
import { Duration, Effect, Option, Schedule } from "effect";
import { StoriesCollabRPCClient } from "$lib/effect";
import { storyClientEditor } from "./storyClientEditor";
import { StoryCollabEvent } from "./storyCollabState";

export const STORY_TICKET_RETRY = Schedule.exponential(Duration.millis(400)).pipe(
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(4)),
);

export interface StoryTicketOptions {
  readonly storyId: string;
  readonly editor: Editor | null;
}

const requestStoryTicket = Effect.fn("stories.collab.ticket")(function* ({
  storyId,
  editor,
}: StoryTicketOptions) {
  const client = yield* StoriesCollabRPCClient;

  const fields = yield* storyClientEditor(editor);

  return yield* client.StoryCollabTicket({ storyId, ...fields }).pipe(
    Effect.retry({
      schedule: STORY_TICKET_RETRY,
      while: ({ _tag }) => _tag !== "StoryNotFoundError" && _tag !== "StoryClientOutdatedError",
    }),
  );
});

const refused = (event: StoryCollabEvent) => ({ event, token: Option.none<string>() });

export const storyTicketOutcome = (options: StoryTicketOptions) =>
  requestStoryTicket(options).pipe(
    Effect.map(({ room, token }) => ({
      event: StoryCollabEvent.Ticket({ room }),
      token: Option.some(token),
    })),
    Effect.catchTags({
      StoryNotFoundError: () => Effect.succeed(refused(StoryCollabEvent.TicketMissing())),
      StoryClientOutdatedError: () => Effect.succeed(refused(StoryCollabEvent.TicketOutdated())),
      StoryOwnerUnavailableError: () => Effect.succeed(refused(StoryCollabEvent.TicketFailed())),
      DbError: () => Effect.succeed(refused(StoryCollabEvent.TicketFailed())),
      RpcClientError: () => Effect.succeed(refused(StoryCollabEvent.TicketFailed())),
    }),
  );
