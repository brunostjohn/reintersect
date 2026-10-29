import type { StoryPhase } from "@reintersect/effect/schema";
import { m } from "@reintersect/copy/messages";
import { phaseLabel } from "$lib/components/circleChat/primitives/statusLabel";

interface StoryPhaseLineOptions {
  readonly phase: StoryPhase;
  readonly waitingOnLabel?: string | null;
}

export const storyPhaseLine = ({ phase, waitingOnLabel }: StoryPhaseLineOptions) =>
  phase === "waiting" && waitingOnLabel
    ? m.circle_chat_status_waiting_on({ name: waitingOnLabel })
    : phaseLabel(phase);

export const storyTitle = (title: string) =>
  title.trim().length > 0 ? title : m.stories_timeline_untitled();

const STARTED_ON = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  year: "numeric",
});

export const startedOn = (at: number) => STARTED_ON.format(at);
