import type {
  FeatureAnimationOptions,
  FeatureMotionMode,
  FeatureMotionOptions,
} from "./feature-types";

const ENTER_EASING = "cubic-bezier(0.23, 1, 0.32, 1)";
const DRAWER_EASING = "cubic-bezier(0.32, 0.72, 0, 1)";
const ENTER_SCALE = 0.96;
const EXIT_SCALE = 0.97;
const MAX_TRAVEL_PX = 24;
const SETTLE_GRACE_MS = 250;

const TIMING: Record<
  FeatureMotionMode,
  { enter: number; exit: number; overlayEnter: number; overlayExit: number; easing: string }
> = {
  expansion: { enter: 200, exit: 150, overlayEnter: 160, overlayExit: 140, easing: ENTER_EASING },
  drawer: { enter: 280, exit: 240, overlayEnter: 160, overlayExit: 140, easing: DRAWER_EASING },
  keyboard: { enter: 120, exit: 120, overlayEnter: 120, overlayExit: 120, easing: ENTER_EASING },
  reduced: { enter: 160, exit: 140, overlayEnter: 160, overlayExit: 140, easing: ENTER_EASING },
};

export const clamp = (value: number, max: number) => Math.min(Math.max(value, 0), max);

export const travelOffset = (panel: DOMRect, card: DOMRect) => {
  const x = card.left + card.width / 2 - (panel.left + panel.width / 2);
  const y = card.top + card.height / 2 - (panel.top + panel.height / 2);
  const distance = Math.hypot(x, y);
  const scale = distance > MAX_TRAVEL_PX ? MAX_TRAVEL_PX / distance : 1;

  return { x: x * scale, y: y * scale };
};

export const originOf = (panel: DOMRect, card: DOMRect) => {
  const x = clamp(card.left + card.width / 2 - panel.left, panel.width);
  const y = clamp(card.top + card.height / 2 - panel.top, panel.height);

  return `${x}px ${y}px`;
};

const sampleOf = (element: HTMLElement) => {
  const style = getComputedStyle(element);

  return { transform: style.transform || "none", opacity: style.opacity || "1" };
};

export const createFeatureMotion = (options: FeatureMotionOptions) => {
  const { panel, source, overlay } = options;
  const runtime = {
    active: new Map<HTMLElement, Animation>(),
    closing: false,
    destroyed: false,
    offset: { x: 0, y: 0 },
  };

  const resolveMode = () => {
    if (options.reducedMotion) return "reduced";
    if (options.keyboard) return "keyboard";
    if (options.isDrawer()) return "drawer";

    return "expansion";
  };
  const play = ({ element, frames, duration, easing, fill }: FeatureAnimationOptions) => {
    runtime.active.get(element)?.cancel();
    const animation = element.animate(frames, { duration, easing, fill });
    runtime.active.set(element, animation);

    return new Promise<void>((resolve) => {
      const deadline = window.setTimeout(() => {
        try {
          animation.finish();
        } catch {
          animation.cancel();
        }
        resolve();
      }, duration + SETTLE_GRACE_MS);
      const settle = () => {
        window.clearTimeout(deadline);
        resolve();
      };

      void animation.finished.then(settle, settle);
    });
  };

  const enterFrames = (mode: FeatureMotionMode): Keyframe[] => {
    if (mode === "drawer") return [{ transform: "translateY(100%)" }, { transform: "none" }];
    if (mode !== "expansion") return [{ opacity: 0 }, { opacity: 1 }];

    return [
      {
        opacity: 0,
        transform: `translate(${runtime.offset.x}px, ${runtime.offset.y}px) scale(${ENTER_SCALE})`,
      },
      { opacity: 1, transform: "none" },
    ];
  };
  const exitFrames = (mode: FeatureMotionMode): Keyframe[] => {
    const sample = sampleOf(panel);
    if (mode === "drawer")
      return [{ transform: sample.transform }, { transform: "translateY(100%)" }];
    if (mode !== "expansion") return [{ opacity: sample.opacity }, { opacity: 0 }];

    return [
      { opacity: sample.opacity, transform: sample.transform },
      {
        opacity: 0,
        transform: `translate(${runtime.offset.x}px, ${runtime.offset.y}px) scale(${EXIT_SCALE})`,
      },
    ];
  };

  const open = () => {
    const mode = resolveMode();
    const timing = TIMING[mode];
    if (mode === "expansion") {
      const panelRect = panel.getBoundingClientRect();
      const cardRect = source.getBoundingClientRect();
      runtime.offset = travelOffset(panelRect, cardRect);
      panel.style.transformOrigin = originOf(panelRect, cardRect);
    }

    const enter = play({
      element: panel,
      frames: enterFrames(mode),
      duration: timing.enter,
      easing: timing.easing,
      fill: "backwards",
    });
    const overlayEnter = overlay
      ? [
          play({
            element: overlay,
            frames: [{ opacity: 0 }, { opacity: 1 }],
            duration: timing.overlayEnter,
            easing: ENTER_EASING,
            fill: "backwards",
          }),
        ]
      : [];

    return Promise.allSettled([enter, ...overlayEnter]).then(
      () => !(runtime.closing || runtime.destroyed),
    );
  };
  const close = () => {
    runtime.closing = true;
    const mode = resolveMode();
    const timing = TIMING[mode];
    const frames = exitFrames(mode);
    const overlaySample = overlay ? sampleOf(overlay) : null;

    const exit = play({
      element: panel,
      frames,
      duration: timing.exit,
      easing: timing.easing,
      fill: "forwards",
    });
    const overlayExit =
      overlay && overlaySample
        ? [
            play({
              element: overlay,
              frames: [{ opacity: overlaySample.opacity }, { opacity: 0 }],
              duration: timing.overlayExit,
              easing: ENTER_EASING,
              fill: "forwards",
            }),
          ]
        : [];

    return Promise.allSettled([exit, ...overlayExit]).then(() => undefined);
  };
  const destroy = () => {
    runtime.destroyed = true;
    for (const animation of runtime.active.values()) animation.cancel();
    runtime.active.clear();
    panel.style.removeProperty("transform-origin");
  };

  return { open, close, destroy };
};
