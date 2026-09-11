import type { DemoView } from "$lib/components/homepage/product/types";
import type { ChapterFrame } from "./types";
import { conversationPane, createState } from "./chapter-state";
import { DECIDE_TIMELINE, DISCUSS_TIMELINE } from "./chapter-timeline-cues";
import {
  CURSOR_FADE_MS,
  clamp,
  cssEase,
  cubicInOut,
  cubicOut,
  cue,
  cursorFor,
  DECISION_ACTIONS_REVEAL_MS,
  DECISION_REVEAL_MS,
  decisionPhaseAt,
  focusAt,
  PANE_LEAD_MS,
  paneTo,
  paneTravelAfterAt,
  paneTravelAt,
  progressAt,
  sourcePane,
} from "./chapter-timeline-shared";

const discussPaneAt = ({
  elapsedMs,
  timeline,
  sourceLayer,
  composeLayer,
  postStarted,
}: {
  elapsedMs: number;
  timeline: typeof DISCUSS_TIMELINE;
  sourceLayer: number;
  composeLayer: number;
  postStarted: boolean;
}) => {
  if (elapsedMs < cue(timeline, "relatedOpen").at) return conversationPane();
  if (sourceLayer > 0.5) {
    return sourcePane(paneTravelAfterAt(elapsedMs, cue(timeline, "sourceOpen").at));
  }
  if (composeLayer > 0.5) {
    if (elapsedMs < cue(timeline, "composeReturn").at) {
      return conversationPane(
        "similar",
        20,
        paneTravelAfterAt(elapsedMs, cue(timeline, "relatedOpen").at),
      );
    }

    return paneTo(
      "source-quote",
      "draft-title",
      paneTravelAfterAt(elapsedMs, cue(timeline, "composeReturn").at),
    );
  }
  if (postStarted) {
    const replyTargets = ["reply-design", "reply-subreply", "reply-engineering", "reply-product"];
    const replyCues = ["reply1", "reply2", "reply3", "reply4"].map((id) => cue(timeline, id));
    const activeIndex = replyCues.findLastIndex((replyCue) => elapsedMs >= replyCue.at);
    if (activeIndex < 0) {
      return conversationPane(
        "conversation-title",
        0,
        paneTravelAfterAt(elapsedMs, cue(timeline, "post").at),
      );
    }

    if (activeIndex === 0) {
      return conversationPane(
        replyTargets[activeIndex],
        20,
        paneTravelAfterAt(elapsedMs, replyCues[activeIndex].at),
      );
    }

    const from = replyTargets[activeIndex - 1];
    return paneTo(
      from,
      replyTargets[activeIndex],
      paneTravelAfterAt(elapsedMs, replyCues[activeIndex].at),
    );
  }

  return conversationPane();
};

const discussViewAt = (sourceLayer: number, composeLayer: number): DemoView => {
  if (sourceLayer > 0.5) return "source";
  if (composeLayer > 0.5) return "compose";

  return "conversation";
};

export const discussFrame = (elapsedMs: number): ChapterFrame => {
  const timeline = DISCUSS_TIMELINE;
  const relatedOpen = cubicOut(progressAt(elapsedMs, cue(timeline, "relatedOpen")));
  const sourceOpen = cubicOut(progressAt(elapsedMs, cue(timeline, "sourceOpen")));
  const composeReturn = cubicOut(progressAt(elapsedMs, cue(timeline, "composeReturn")));
  const post = cubicOut(progressAt(elapsedMs, cue(timeline, "post")));
  const relatedProgress = relatedOpen * (1 - post);
  const sourceLayer = sourceOpen * (1 - composeReturn);
  const composeLayer = Math.max(1 - sourceLayer, 0) * (1 - post);
  const conversationLayer = post;
  const replyCues = ["reply1", "reply2", "reply3", "reply4"].map((id) => cue(timeline, id));
  const replyProgresses = replyCues.map((replyCue) => cubicOut(progressAt(elapsedMs, replyCue)));
  const replyReveals = [replyProgresses[0], replyProgresses[2], replyProgresses[3], 0];
  const replyCount = replyProgresses.filter((progress) => progress > 0).length;
  const latestReplyAt = replyCues.filter((replyCue) => elapsedMs >= replyCue.at).at(-1)?.at;
  const postStarted = elapsedMs >= cue(timeline, "post").at;
  const pane = discussPaneAt({
    elapsedMs,
    timeline,
    sourceLayer,
    composeLayer,
    postStarted,
  });
  const cursor = cursorFor(
    elapsedMs,
    [
      {
        at: cue(timeline, "sourceOpen").at,
        target: "similar",
        fadeAt: cue(timeline, "sourceOpen").at,
      },
      {
        at: cue(timeline, "composeReturn").at,
        target: "source-back",
        fadeAt: cue(timeline, "composeReturn").at,
      },
      { at: cue(timeline, "post").at, target: "post", fadeAt: cue(timeline, "post").at },
    ],
    "new-conversation",
  );
  const state = createState(elapsedMs, {
    view: discussViewAt(sourceLayer, composeLayer),
    relatedProgress,
    replyCount,
    replyCountProgress: latestReplyAt === undefined ? 1 : clamp((elapsedMs - latestReplyAt) / 100),
    replyReveals,
    subreplyProgress: replyProgresses[1],
    typingProgress:
      progressAt(elapsedMs, cue(timeline, "post")) *
      (1 -
        cubicOut(
          clamp((elapsedMs - (cue(timeline, "reply1").at - CURSOR_FADE_MS)) / CURSOR_FADE_MS),
        )),
    clarificationProgress: 0,
    focus: focusAt(elapsedMs, timeline),
    pane,
    layers: {
      compose: composeLayer,
      source: sourceLayer,
      conversation: conversationLayer,
      agent: 0,
      github: 0,
    },
  });

  return { state, cursor };
};

export const decideFrame = (elapsedMs: number): ChapterFrame => {
  const timeline = DECIDE_TIMELINE;
  const publishedCue = cue(timeline, "published");
  const resolveCue = cue(timeline, "resolve");
  const publishProgress = cubicInOut(clamp((elapsedMs - publishedCue.at) / DECISION_REVEAL_MS));
  const actionsStart = publishedCue.at + DECISION_REVEAL_MS;
  const footprintSettledAt = publishedCue.at + publishedCue.duration;
  const phase = decisionPhaseAt(elapsedMs, timeline);
  const published = elapsedMs >= actionsStart;
  const state = createState(elapsedMs, {
    replyCount: 4,
    replyReveals: [1, 1, 1, 1],
    subreplyProgress: 1,
    decisionInsertionProgress: clamp(
      (elapsedMs - resolveCue.at) / (footprintSettledAt - resolveCue.at),
    ),
    pendingEntranceProgress: cssEase(progressAt(elapsedMs, resolveCue)),
    decision: published,
    decisionPhase: published ? "published" : phase,
    decisionProgress: publishProgress,
    actionsProgress: cubicOut(clamp((elapsedMs - actionsStart) / DECISION_ACTIONS_REVEAL_MS)),
    pane: decidePaneAt(elapsedMs, timeline),
    focus: focusAt(elapsedMs, timeline),
  });
  const cursor = cursorFor(
    elapsedMs,
    [{ at: resolveCue.at, target: "resolve", fadeAt: resolveCue.at }],
    "resolve",
  );

  return { state, cursor };
};

const decidePaneAt = (elapsedMs: number, timeline: typeof DECIDE_TIMELINE) => {
  const resolveCue = cue(timeline, "resolve");
  const decisionStart = resolveCue.at + resolveCue.duration;
  if (elapsedMs < resolveCue.at - PANE_LEAD_MS) return conversationPane();
  if (elapsedMs < resolveCue.at) {
    return conversationPane("resolve", 20, paneTravelAt(elapsedMs, resolveCue.at));
  }
  if (elapsedMs < cue(timeline, "published").at) {
    return paneTo("resolve", "decision", paneTravelAfterAt(elapsedMs, decisionStart));
  }

  return conversationPane("decision", 20, 1);
};
