import type { Timeline } from "./chapter-timeline-shared";
import type { ChapterFrame } from "./types";
import {
  PERMALINK_RING_MS,
  permalinkRingAlphaAt,
} from "$lib/components/homepage/product/permalink-ring";
import { conversationPane, createState } from "./chapter-state";
import { REMEMBER_TIMELINE } from "./chapter-timeline-cues";
import {
  CAMERA_TRAVEL_MS,
  CURSOR_FADE_MS,
  cameraEase,
  clamp,
  cubicInOut,
  cubicOut,
  cue,
  cursorFor,
  DECISION_REVEAL_MS,
  focusAt,
  PANE_LEAD_MS,
  PANE_TRAVEL_MS,
  paneTo,
  paneTravelAfterAt,
  paneTravelAt,
  progressAt,
  sourcePane,
} from "./chapter-timeline-shared";

export const DECISION_RETURN_LEAD_MS = PANE_TRAVEL_MS + CAMERA_TRAVEL_MS;

const decisionReturnTravelAt = (elapsedMs: number, at: number) =>
  cameraEase(clamp((elapsedMs - (at - DECISION_RETURN_LEAD_MS)) / DECISION_RETURN_LEAD_MS));

const rememberPaneAt = ({
  elapsedMs,
  timeline,
  sourceLayer,
}: {
  elapsedMs: number;
  timeline: Timeline;
  sourceLayer: number;
}) => {
  const contextAt = cue(timeline, "context").at;
  const citeAt = cue(timeline, "cite").at;
  const sourceOpenAt = cue(timeline, "sourceOpen").at;
  const sourceReturnAt = cue(timeline, "sourceReturn").at;
  const clarificationAt = cue(timeline, "clarification").at;
  const menuAt = cue(timeline, "menu").at;
  const updatingAt = cue(timeline, "updating").at;
  const newDecisionAt = cue(timeline, "newDecision").at;

  if (elapsedMs < contextAt - PANE_LEAD_MS) return conversationPane();
  if (elapsedMs < contextAt) {
    return conversationPane("context", 20, paneTravelAt(elapsedMs, contextAt));
  }
  if (elapsedMs < citeAt - PANE_LEAD_MS) {
    return paneTo("context", "context-claim", paneTravelAfterAt(elapsedMs, contextAt));
  }
  if (elapsedMs < sourceOpenAt - PANE_LEAD_MS) {
    return paneTo("context-claim", "citation-engineering", paneTravelAt(elapsedMs, citeAt));
  }
  if (elapsedMs < sourceOpenAt) {
    return paneTo("citation-engineering", "citation-engineering", 1);
  }
  if (sourceLayer > 0.5) {
    return sourcePane(paneTravelAfterAt(elapsedMs, sourceOpenAt));
  }
  if (elapsedMs < sourceReturnAt) return paneTo("citation-engineering", "context-claim", 1);
  if (elapsedMs < clarificationAt) {
    return paneTo("source-quote", "context-claim", paneTravelAfterAt(elapsedMs, sourceReturnAt));
  }
  if (elapsedMs < menuAt - DECISION_RETURN_LEAD_MS) {
    return paneTo(
      "context-claim",
      "reply-clarification",
      paneTravelAfterAt(elapsedMs, clarificationAt),
    );
  }
  if (elapsedMs < updatingAt - PANE_LEAD_MS) {
    return paneTo(
      "reply-clarification",
      "decision-menu",
      decisionReturnTravelAt(elapsedMs, menuAt),
    );
  }
  if (elapsedMs < newDecisionAt) {
    return paneTo("decision-menu", "decision-menu", 1);
  }

  return paneTo("decision-menu", "updated-clause", paneTravelAfterAt(elapsedMs, newDecisionAt));
};

export const NEW_REPLY_BADGE_EXIT_MS = 1500;
export const UPDATED_NOTE_SETTLE_MS = 400;

const cubicIn = (value: number) => value * value * value;

const rememberDecisionPhaseAt = (elapsedMs: number, timeline: Timeline) => {
  if (
    elapsedMs >= cue(timeline, "updating").at &&
    elapsedMs < cue(timeline, "newDecision").at + DECISION_REVEAL_MS
  ) {
    return "updating" as const;
  }

  return "published" as const;
};

const rememberReplyStatsAt = (elapsedMs: number, timeline: Timeline) => {
  const clarificationAt = cue(timeline, "clarification").at;
  if (elapsedMs < clarificationAt) return { count: 4, progress: 1 };

  return { count: 5, progress: clamp((elapsedMs - clarificationAt) / 100) };
};

export const rememberFrame = (elapsedMs: number): ChapterFrame => {
  const timeline = REMEMBER_TIMELINE;
  const sourceOpen = cubicOut(progressAt(elapsedMs, cue(timeline, "sourceOpen")));
  const sourceReturn = cubicOut(progressAt(elapsedMs, cue(timeline, "sourceReturn")));
  const sourceProgress = sourceOpen * (1 - sourceReturn);
  const updatingCue = cue(timeline, "updating");
  const clarificationCue = cue(timeline, "clarification");
  const newDecisionCue = cue(timeline, "newDecision");
  const updateEnd = newDecisionCue.at + DECISION_REVEAL_MS;
  const replyStats = rememberReplyStatsAt(elapsedMs, timeline);
  const updateProgress = cubicInOut(
    clamp((elapsedMs - updatingCue.at) / Math.max(1, updateEnd - updatingCue.at)),
  );
  const newDecisionProgress = cubicInOut(progressAt(elapsedMs, newDecisionCue));
  const sourceLayer = sourceProgress;
  const conversationLayer = 1 - sourceLayer;
  const view = sourceLayer > 0.5 ? "source" : "conversation";
  const menuFade = cubicOut(clamp((elapsedMs - updatingCue.at) / CURSOR_FADE_MS));
  const menuProgress = cubicOut(progressAt(elapsedMs, cue(timeline, "menu"))) * (1 - menuFade);
  const citationFade = cubicOut(
    clamp((elapsedMs - cue(timeline, "sourceOpen").at) / CURSOR_FADE_MS),
  );
  const citationEntrance = cubicOut(progressAt(elapsedMs, cue(timeline, "cite")));
  const cited = elapsedMs >= cue(timeline, "cite").at;
  const pane = rememberPaneAt({ elapsedMs, timeline, sourceLayer });
  const state = createState(elapsedMs, {
    view,
    replyCount: replyStats.count,
    replyCountProgress: replyStats.progress,
    replyReveals: [1, 1, 1, 1],
    subreplyProgress: 1,
    decisionInsertionProgress: 1,
    decision: true,
    decisionContext: elapsedMs >= cue(timeline, "context").at,
    citation: cited && citationFade < 1 ? "engineering" : null,
    clarificationProgress: cubicOut(progressAt(elapsedMs, clarificationCue)),
    clarificationRingAlpha: permalinkRingAlphaAt(elapsedMs - clarificationCue.at),
    clarificationSeenProgress: cubicIn(
      clamp((elapsedMs - clarificationCue.readUntil) / NEW_REPLY_BADGE_EXIT_MS),
    ),
    contextProgress: cubicOut(progressAt(elapsedMs, cue(timeline, "context"))),
    citationProgress: citationEntrance * (1 - citationFade),
    decisionMenuProgress: menuProgress,
    updateProgress,
    updatedDecisionProgress: newDecisionProgress,
    updatedRingAlpha: permalinkRingAlphaAt(elapsedMs - newDecisionCue.at),
    updatedNoteSurface:
      1 -
      cubicOut(
        clamp(
          (elapsedMs - (newDecisionCue.at + PERMALINK_RING_MS - UPDATED_NOTE_SETTLE_MS)) /
            UPDATED_NOTE_SETTLE_MS,
        ),
      ),
    decisionProgress: 1,
    decisionPhase: rememberDecisionPhaseAt(elapsedMs, timeline),
    focus: focusAt(elapsedMs, timeline),
    pane,
    layers: {
      compose: 0,
      source: sourceLayer,
      conversation: conversationLayer,
      agent: 0,
      github: 0,
    },
  });
  const cursor = cursorFor(
    elapsedMs,
    [
      { at: cue(timeline, "context").at, target: "context" },
      {
        at: cue(timeline, "cite").at,
        target: "citation-engineering",
        hover: true,
        fadeAt: cue(timeline, "sourceOpen").at,
      },
      {
        at: cue(timeline, "sourceOpen").at,
        target: "citation-source",
        fadeAt: cue(timeline, "sourceOpen").at,
      },
      {
        at: cue(timeline, "sourceReturn").at,
        target: "source-back",
        fadeAt: cue(timeline, "sourceReturn").at,
      },
      { at: cue(timeline, "menu").at, target: "decision-menu" },
      {
        at: cue(timeline, "updating").at,
        target: "update",
        fadeAt: cue(timeline, "updating").at,
      },
    ],
    "decision",
  );

  return { state, cursor };
};
