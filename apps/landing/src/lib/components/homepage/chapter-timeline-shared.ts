import type {
  DemoAgentReveal,
  DemoCursor,
  DemoPane,
  DemoState,
  DemoView,
} from "$lib/components/homepage/product/types";
import {
  AGENT_STATUS_REVEAL_MS,
  cubicBezier,
  DECISION_ACTIONS_REVEAL_MS,
  DECISION_RUN_REVEAL_MS,
} from "$lib/components/homepage/product/entrance";
import { EMPTY_FOCUS } from "./chapter-state";

export { AGENT_STATUS_REVEAL_MS, DECISION_ACTIONS_REVEAL_MS, DECISION_RUN_REVEAL_MS };

export const OVERVIEW_LEAD_IN_MS = 500;
export const RELATED_REVEAL_MS = 180;
export const DECISION_REVEAL_MS = 280;
export const AGENT_ROW_REVEAL_MS = 300;
export const AGENT_MESSAGE_REVEAL_MS = 200;
export const PANE_REVEAL_MS = 200;
export const PANE_TRAVEL_MS = 300;
export const PANE_LEAD_MS = 450;
export const CAMERA_TRAVEL_MS = 400;
export const FOCUS_ENTER_MS = 160;
export const FOCUS_EXIT_MS = 120;
export const CURSOR_APPROACH_MS = 450;
export const CURSOR_PRESS_MS = 160;
export const CURSOR_FADE_IN_MS = 120;
export const CURSOR_FADE_OUT_DELAY_MS = 240;
export const CURSOR_FADE_MS = 180;

export interface TimelineStep {
  id: string;
  duration: number;
  readHoldMs: number;
  focusTarget?: string | null;
  spotlight?: boolean;
  beat?: boolean;
  contentReadyMs?: number;
}

export interface TimelineCue {
  id: string;
  at: number;
  frameAt: number;
  duration: number;
  readAt: number;
  readHoldMs: number;
  readUntil: number;
  focusTarget: string | null;
  spotlight: boolean;
  beat: boolean;
}

export interface Timeline {
  cues: Readonly<Record<string, TimelineCue>>;
  duration: number;
}

const frameAtForStep = ({
  startAt,
  duration,
  focusTarget,
  sameFocus,
}: {
  startAt: number;
  duration: number;
  focusTarget: string | null;
  sameFocus: boolean;
}) => startAt + (focusTarget && !sameFocus ? Math.max(duration, PANE_TRAVEL_MS) : duration);

const readAtForFrame = ({
  frameAt,
  focusTarget,
  sameFocus,
  spotlight,
}: {
  frameAt: number;
  focusTarget: string | null;
  sameFocus: boolean;
  spotlight: boolean;
}) =>
  frameAt + (focusTarget && !sameFocus ? CAMERA_TRAVEL_MS + (spotlight ? FOCUS_ENTER_MS : 0) : 0);

export const buildTimeline = (steps: readonly TimelineStep[]): Timeline => {
  const result = steps.reduce<{ cues: Record<string, TimelineCue>; duration: number }>(
    (current, step, index) => {
      const { readHoldMs } = step;
      const focusTarget = step.focusTarget ?? null;
      const spotlight = step.spotlight ?? false;
      const sameFocus = focusTarget !== null && steps[index - 1]?.focusTarget === focusTarget;
      const at = current.duration;
      const frameAtValue = frameAtForStep({
        startAt: at,
        duration: step.duration,
        focusTarget,
        sameFocus,
      });
      const normalReadAt = readAtForFrame({
        frameAt: frameAtValue,
        focusTarget,
        sameFocus,
        spotlight,
      });
      const readAtValue = Math.max(normalReadAt, at + (step.contentReadyMs ?? 0));
      const readUntil = readAtValue + readHoldMs;
      const nextFocusTarget = steps[index + 1]?.focusTarget ?? null;
      const focusExit =
        focusTarget && nextFocusTarget !== focusTarget && spotlight ? FOCUS_EXIT_MS : 0;

      return {
        cues: {
          ...current.cues,
          [step.id]: {
            id: step.id,
            at,
            frameAt: frameAtValue,
            duration: step.duration,
            readAt: readAtValue,
            readHoldMs,
            readUntil,
            focusTarget,
            spotlight,
            beat: step.beat ?? readHoldMs > 0,
          },
        },
        duration: readHoldMs > 0 ? readUntil + focusExit : at + step.duration,
      };
    },
    { cues: {}, duration: 0 },
  );

  return result;
};
export const clamp = (value: number) => Math.max(0, Math.min(1, value));

export const normalizedElapsed = (elapsedMs: number, duration: number) =>
  Number.isFinite(elapsedMs) ? clamp(elapsedMs / Math.max(1, duration)) * duration : 0;

export const progressAt = (elapsedMs: number, timelineCue: TimelineCue) =>
  clamp((elapsedMs - timelineCue.at) / Math.max(1, timelineCue.duration));

export const paneTravelAt = (elapsedMs: number, at: number) =>
  cameraEase(clamp((elapsedMs - (at - PANE_LEAD_MS)) / PANE_LEAD_MS));

export const paneTravelAfterAt = (elapsedMs: number, at: number) =>
  cameraEase(clamp((elapsedMs - at) / PANE_TRAVEL_MS));

export const cubicOut = (value: number) => 1 - (1 - value) ** 3;

export const cubicInOut = (value: number) =>
  value < 0.5 ? 4 * value ** 3 : 1 - (-2 * value + 2) ** 3 / 2;

export const cssEase = (value: number) =>
  cubicBezier(value, { x1: 0.25, y1: 0.1, x2: 0.25, y2: 1 });
export const cameraEase = (value: number) =>
  cubicBezier(value, { x1: 0.77, y1: 0, x2: 0.175, y2: 1 });
export const focusEase = (value: number) =>
  cubicBezier(value, { x1: 0.23, y1: 1, x2: 0.32, y2: 1 });

export const decisionPhaseAt = (elapsedMs: number, timeline: Timeline) => {
  if (elapsedMs >= cue(timeline, "composing").at) return "composing" as const;
  if (elapsedMs >= cue(timeline, "extracting").at) return "extracting" as const;
  if (elapsedMs >= cue(timeline, "gathering").at) return "gathering" as const;
  if (elapsedMs >= cue(timeline, "resolve").at) return "gathering" as const;

  return "none" as const;
};

const focusOpacityAt = ({
  elapsedMs,
  readAt: readAtMs,
  readUntil,
}: {
  elapsedMs: number;
  readAt: number;
  readUntil: number;
}) => {
  if (elapsedMs < readAtMs - FOCUS_ENTER_MS) return 0;
  if (elapsedMs < readAtMs) {
    return focusEase(clamp((elapsedMs - readAtMs + FOCUS_ENTER_MS) / FOCUS_ENTER_MS));
  }
  if (elapsedMs < readUntil) return 1;

  return 1 - focusEase(clamp((elapsedMs - readUntil) / FOCUS_EXIT_MS));
};

export const focusAt = (elapsedMs: number, timeline: Timeline) => {
  const cues = Object.values(timeline.cues);
  const activeIndex = cues.findLastIndex((timelineCue) => elapsedMs >= timelineCue.at);
  if (activeIndex < 0) return EMPTY_FOCUS;

  const active = cues[activeIndex];
  if (active.focusTarget === null) {
    if (active.readHoldMs === 0) return EMPTY_FOCUS;

    return {
      target: null,
      spotlight: false,
      opacity: 0,
      cameraProgress: cameraEase(clamp((elapsedMs - active.frameAt) / CAMERA_TRAVEL_MS)),
      key: active.id,
      ready: elapsedMs >= active.frameAt,
    };
  }

  const focusCues = cues.slice(0, activeIndex + 1).filter((timelineCue) => timelineCue.focusTarget);
  const current = focusCues.at(-1);
  if (!current) return EMPTY_FOCUS;
  const previous = focusCues.at(-2);
  if (previous?.focusTarget === current.focusTarget && elapsedMs < current.frameAt) {
    return {
      target: previous.focusTarget,
      spotlight: previous.spotlight,
      opacity: 1,
      cameraProgress: 1,
      key: current.id,
      ready: true,
    };
  }
  if (
    current.readHoldMs === 0 &&
    previous?.focusTarget === current.focusTarget &&
    elapsedMs >= current.frameAt
  ) {
    return {
      target: current.focusTarget,
      spotlight: current.spotlight,
      opacity: 1,
      cameraProgress: 1,
      key: current.id,
      ready: true,
    };
  }
  if (elapsedMs < current.frameAt) {
    if (!previous || elapsedMs >= previous.readUntil) {
      return {
        target: current.focusTarget,
        spotlight: current.spotlight,
        opacity: 0,
        cameraProgress: 0,
        key: current.id,
        ready: false,
      };
    }

    return {
      target: previous.focusTarget,
      spotlight: previous.spotlight,
      opacity: 1 - focusEase(clamp((elapsedMs - previous.readUntil) / FOCUS_EXIT_MS)),
      cameraProgress: 1,
      key: previous.id,
      ready: true,
    };
  }

  const cameraProgress = cameraEase(clamp((elapsedMs - current.frameAt) / CAMERA_TRAVEL_MS));
  const opacity = focusOpacityAt({
    elapsedMs,
    readAt: current.readAt,
    readUntil: current.readUntil,
  });

  return {
    target: current.focusTarget,
    spotlight: current.spotlight,
    opacity,
    cameraProgress,
    key: current.id,
    ready: true,
  };
};

export const buildViewAt = (agentOpen: number, githubOpen: number, returned: number): DemoView => {
  if (returned > 0.5) return "conversation";
  if (githubOpen > 0.5) return "github";
  if (agentOpen > 0.5) return "agent";

  return "conversation";
};

export const buildAgentPhaseAt = (
  agentOpen: number,
  agentReveals: Record<DemoAgentReveal, number>,
): DemoState["agentPhase"] => {
  if (agentReveals.result >= 1 || agentReveals.pullRequest >= 1) return "complete";
  if (agentReveals.leo >= 1 || agentReveals.sam >= 1) return "working";
  if (agentReveals.file >= 1) return "inspecting";
  if (agentReveals.read >= 1) return "reading";
  if (agentOpen > 0) return "starting";

  return "request";
};
export const cue = (timeline: Timeline, id: string) => timeline.cues[id];

export const sourcePane = (travel = 1): DemoPane => ({
  from: "document-top",
  target: "source-quote",
  fromPosition: 0,
  position: 20,
  travel,
});

export const paneTo = (from: string, target: string, travel: number, position = 20): DemoPane => ({
  from,
  target,
  fromPosition: position,
  position,
  travel: clamp(travel),
});

export const paneCentred = (from: string, target: string, travel: number): DemoPane => ({
  ...paneTo(from, target, travel, 24),
  centre: true,
});

export const cursorFor = (
  elapsedMs: number,
  cues: readonly { at: number; target: string; fadeAt?: number; hover?: boolean }[],
  fallback: string,
): DemoCursor => {
  const activeIndex = cues.findLastIndex((entry) => elapsedMs >= entry.at - CURSOR_APPROACH_MS);
  if (activeIndex < 0) {
    return { from: fallback, target: fallback, travel: 0, press: 0, opacity: 0 };
  }

  const active = cues[activeIndex] ?? { at: 0, target: fallback };
  const previous = cues[activeIndex - 1] ?? { at: 0, target: fallback };
  const approachStart = active.at - CURSOR_APPROACH_MS;
  const travel = cubicInOut(clamp((elapsedMs - approachStart) / CURSOR_APPROACH_MS));
  const press =
    active.hover || activeIndex < 0 || elapsedMs < active.at
      ? 0
      : Math.sin(clamp((elapsedMs - active.at) / CURSOR_PRESS_MS) * Math.PI);
  const fadeAt = active.fadeAt ?? active.at + CURSOR_FADE_OUT_DELAY_MS;
  const fadeIn = clamp((elapsedMs - approachStart) / CURSOR_FADE_IN_MS);
  const fadeOut = 1 - cubicOut(clamp((elapsedMs - fadeAt) / CURSOR_FADE_MS));
  const opacity = fadeIn * fadeOut;

  return {
    from: previous.target,
    target: active.target,
    travel,
    press,
    opacity,
    ...(active.hover ? { trackTarget: true } : {}),
  };
};
