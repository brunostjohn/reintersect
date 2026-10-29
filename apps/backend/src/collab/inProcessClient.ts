import {
  StoryCollabClient,
  StoryCollabNotFoundError,
  StoryCollabRejectedError,
  StoryCollabUnavailableError,
} from "@reintersect/background-jobs/ai/tools";
import { Effect, Layer } from "effect";
import { StoryOwnerRouter } from "#collab/ownership/router";

const STORY_REFUSED_STATUS = 409;

const collabFailures = (storyId: string) => ({
  StoryNotFoundError: () => Effect.fail(new StoryCollabNotFoundError({ storyId })),
  StoryOwnerUnavailableError: () =>
    Effect.fail(new StoryCollabUnavailableError({ storyId, reason: "ownerUnavailable" })),
  StoryViewStaleError: () =>
    Effect.fail(new StoryCollabRejectedError({ storyId, status: STORY_REFUSED_STATUS })),
  StoryLeakRefusedError: () =>
    Effect.fail(new StoryCollabRejectedError({ storyId, status: STORY_REFUSED_STATUS })),
});

export const StoryCollabClientInProcessLive = Layer.effect(
  StoryCollabClient,
  Effect.gen(function* () {
    const router = yield* StoryOwnerRouter;

    return StoryCollabClient.make({
      write: ({ storyId, request }) =>
        router
          .submitWrite(storyId, { _tag: "SubmitWrite", request })
          .pipe(Effect.catchTags(collabFailures(storyId))),
      read: ({ storyId, request }) =>
        router
          .readStory(storyId, { _tag: "ReadStory", request })
          .pipe(Effect.catchTags(collabFailures(storyId))),
    });
  }),
);
