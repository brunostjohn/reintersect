import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit } from "effect";
import { StoryScheduler } from "#mutations/server/stories/scheduler";
import { FailingStorySchedulerLive } from "#mutations/server/stories/testFixtures";

describe("StoryScheduler", () => {
  it.effect("logs and swallows scheduling failures so a committed mutation never fails", () =>
    Effect.gen(function* () {
      const scheduler = yield* StoryScheduler;

      const exits = yield* Effect.all([
        Effect.exit(scheduler.markStoryDirty({ storyId: "story-1", urgency: "normal" })),
        Effect.exit(scheduler.requestStoryWrite({ storyId: "story-1", reason: "manual" })),
        Effect.exit(scheduler.requestAgentRun({ runId: "run-1", action: "undo" })),
        Effect.exit(
          scheduler.requestMerge({
            organizationId: "org-1",
            storyId: "story-1",
            intoStoryId: "story-2",
            requestedByMemberId: "member-1",
          }),
        ),
        Effect.exit(
          scheduler.requestEvidencePurge({
            organizationId: "org-1",
            refs: [{ kind: "chatMessage", id: "message-1" }],
          }),
        ),
        Effect.exit(
          scheduler.requestRegate({
            organizationId: "org-1",
            scope: { _tag: "circle", teamId: "team-1" },
          }),
        ),
        Effect.exit(scheduler.requestBrief({ organizationId: "org-1" })),
        Effect.exit(scheduler.requestSearchSync("story-1")),
      ]);

      expect(exits).toStrictEqual([
        Exit.void,
        Exit.void,
        Exit.void,
        Exit.void,
        Exit.void,
        Exit.void,
        Exit.void,
        Exit.void,
      ]);
    }).pipe(Effect.provide(FailingStorySchedulerLive)),
  );
});
