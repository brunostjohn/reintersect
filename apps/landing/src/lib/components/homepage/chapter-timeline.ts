import type { DemoState } from "$lib/components/homepage/product/types";
import type { ChapterBeat, ChapterFrame, ChapterFrameOptions, ChapterId } from "./types";
import { completeAgentReveals, conversationPane, createState } from "./chapter-state";
import { buildFrame } from "./chapter-timeline-build";
import { TIMELINES } from "./chapter-timeline-cues";
import { decideFrame, discussFrame } from "./chapter-timeline-discuss";
import { rememberFrame } from "./chapter-timeline-remember";
import { normalizedElapsed, sourcePane } from "./chapter-timeline-shared";

export {
  AGENT_MESSAGE_REVEAL_MS,
  CAMERA_TRAVEL_MS,
  DECISION_REVEAL_MS,
  FOCUS_ENTER_MS,
  FOCUS_EXIT_MS,
  OVERVIEW_LEAD_IN_MS,
  PANE_TRAVEL_MS,
  RELATED_REVEAL_MS,
} from "./chapter-timeline-shared";

const createSourceState = (): DemoState =>
  createState(0, {
    view: "source",
    replyCount: 1,
    replyReveals: [1, 0, 0, 0],
    subreplyProgress: 0,
    decision: true,
    decisionInsertionProgress: 1,
    decisionProgress: 1,
    decisionPhase: "published",
    agentPhase: "complete",
    agentCardProgress: 1,
    statusProgress: 1,
    agentReveals: completeAgentReveals(),
    pane: sourcePane(1),
    layers: { compose: 0, source: 1, conversation: 0, agent: 0, github: 0 },
  });

export const SOURCE_STATE = createSourceState();
export const HERO_STATE = createState(0, {
  replyCount: 4,
  replyReveals: [1, 1, 1, 1],
  subreplyProgress: 1,
  decision: true,
  decisionInsertionProgress: 1,
  decisionProgress: 1,
  decisionPhase: "published",
  agentPhase: "complete",
  agentCardProgress: 1,
  statusProgress: 1,
  pane: conversationPane(),
});

export const getChapterDuration = (chapter: ChapterId) => TIMELINES[chapter].duration;

export const chapterBeats = (chapter: ChapterId): readonly ChapterBeat[] =>
  Object.values(TIMELINES[chapter].cues)
    .filter((cue) => cue.beat)
    .map(({ id, at }) => ({ id, at }))
    .sort((a, b) => a.at - b.at);

export const getChapterFrame = ({ chapter, elapsedMs }: ChapterFrameOptions): ChapterFrame => {
  const elapsed = normalizedElapsed(elapsedMs, getChapterDuration(chapter));

  if (chapter === "discuss") return discussFrame(elapsed);
  if (chapter === "decide") return decideFrame(elapsed);
  if (chapter === "remember") return rememberFrame(elapsed);

  return buildFrame(elapsed);
};
