import type { StoryPhase } from "@reintersect/effect/schema";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { mutators } from "@reintersect/zero";
import { Array, Option } from "effect";
import { useZeroMutation } from "$lib/components/zero";

export interface StoryPhaseTarget {
  readonly id: string;
  readonly phase: StoryPhase;
  readonly waitingOnMemberIds: ReadonlyArray<string>;
}

const waitingOnFor = (story: StoryPhaseTarget, phase: StoryPhase) =>
  phase === "waiting"
    ? Option.match(Array.head(story.waitingOnMemberIds), {
        onNone: () => ({}),
        onSome: (waitingOnMemberId) => ({ waitingOnMemberId }),
      })
    : {};

class StorySetPhase {
  readonly #setPhase = useZeroMutation(() => ({
    mutator: mutators.stories.setPhase,
    errorMessage: m.stories_page_status_failed(),
  }));

  readonly set = (story: StoryPhaseTarget, phase: StoryPhase) => {
    if (phase === story.phase) return;

    void this.#setPhase.mutate({
      storyId: story.id,
      phase,
      changeId: createId(),
      at: Date.now(),
      ...waitingOnFor(story, phase),
    });
  };
}

export const useStorySetPhase = () => new StorySetPhase();
