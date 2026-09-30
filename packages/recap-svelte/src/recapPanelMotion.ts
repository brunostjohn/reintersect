import type { RecapPanelMode } from "./types";

const EASE_OUT = "cubic-bezier(0.23, 1, 0.32, 1)";

const DOCK_MS = 280;

const SHEET_IN_MS = 320;

const SHEET_OUT_MS = 220;

const FADE_MS = 200;

const PANEL_ENTER: Record<RecapPanelMode, readonly [Keyframe[], number]> = {
  dock: [
    [
      { opacity: 0, transform: "translateX(24px)" },
      { opacity: 1, transform: "none" },
    ],
    DOCK_MS,
  ],
  sheet: [[{ transform: "translateX(100%)" }, { transform: "none" }], SHEET_IN_MS],
};

const PANEL_EXIT: Record<RecapPanelMode, readonly [Keyframe[], number]> = {
  dock: [
    [
      { opacity: 1, transform: "none" },
      { opacity: 0, transform: "translateX(16px)" },
    ],
    FADE_MS,
  ],
  sheet: [[{ transform: "none" }, { transform: "translateX(100%)" }], SHEET_OUT_MS],
};

const FADE_IN: Keyframe[] = [{ opacity: 0 }, { opacity: 1 }];

const FADE_OUT: Keyframe[] = [{ opacity: 1 }, { opacity: 0 }];

interface PanelMotionOptions {
  readonly panel: HTMLElement;
  readonly backdrop: HTMLElement | undefined;
  readonly mode: RecapPanelMode;
}

const play = (node: Element, frames: Keyframe[], duration: number): Animation | undefined =>
  node.animate(frames, { duration, easing: EASE_OUT, fill: "backwards" });

const settled = (animation: Animation | undefined) =>
  animation === undefined
    ? Promise.resolve()
    : animation.finished.then(
        () => undefined,
        () => undefined,
      );

export const enterPanel = (panel: HTMLElement, mode: RecapPanelMode) => {
  const [frames, duration] = PANEL_ENTER[mode];

  play(panel, frames, duration);
};

export const enterBackdrop = (backdrop: HTMLElement) => {
  play(backdrop, FADE_IN, FADE_MS);
};

export const exitPanel = ({ panel, backdrop, mode }: PanelMotionOptions) => {
  const [frames, duration] = PANEL_EXIT[mode];
  const hold = { duration, easing: EASE_OUT, fill: "forwards" } as const;

  return Promise.all([
    settled(panel.animate(frames, hold)),
    settled(backdrop?.animate(FADE_OUT, { ...hold, duration: FADE_MS })),
  ]);
};

export const pinPanel = (panel: HTMLElement) => {
  const frame = panel.offsetParent;

  if (!(frame instanceof HTMLElement)) return;

  const from = frame.getBoundingClientRect();
  const box = panel.getBoundingClientRect();

  Object.assign(panel.style, {
    position: "absolute",
    top: `${box.top - from.top}px`,
    left: `${box.left - from.left}px`,
    width: `${box.width}px`,
    height: `${box.height}px`,
  });
};

export const slideColumn = (column: HTMLElement | undefined) => {
  if (column === undefined) return () => undefined;

  const before = column.getBoundingClientRect().left;

  for (const running of column.getAnimations?.() ?? []) running.cancel();

  return () => {
    const shift = before - column.getBoundingClientRect().left;

    if (Math.abs(shift) < 1) return;

    column.animate([{ transform: `translateX(${shift}px)` }, { transform: "none" }], {
      duration: DOCK_MS,
      easing: EASE_OUT,
    });
  };
};
