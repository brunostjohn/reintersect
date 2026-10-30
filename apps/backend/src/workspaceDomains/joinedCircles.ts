import { Array, Effect } from "effect";
import { publishStoryAccessChange } from "#collab/auth/publish";
import { StoryScheduler } from "#mutations/server/stories/scheduler";

interface RegateJoinedCirclesOptions {
  readonly organizationId: string;
  readonly memberId: string;
  readonly teamIds: ReadonlyArray<string>;
}

export const regateJoinedCircles = Effect.fn("workspaceDomains.regateJoinedCircles")(function* ({
  organizationId,
  memberId,
  teamIds,
}: RegateJoinedCirclesOptions) {
  const stories = yield* StoryScheduler;

  const joined = Array.dedupe(teamIds);

  if (!Array.isNonEmptyReadonlyArray(joined)) return;

  yield* Effect.annotateCurrentSpan({
    "member.id": memberId,
    "stories.regated_circles": joined.length,
  });
  yield* publishStoryAccessChange({ _tag: "member", memberId });
  yield* Effect.forEach(
    joined,
    (teamId) => stories.requestRegate({ organizationId, scope: { _tag: "circle", teamId } }),
    { discard: true },
  );
});
