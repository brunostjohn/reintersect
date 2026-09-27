const DROP_DISTANCE_PX = 28;
const DROP_DURATION_MS = 240;
const DROP_EASING = "cubic-bezier(0.34, 1.45, 0.64, 1)";
const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

interface DropEmojiOptions {
  source: HTMLElement;
  emoji: string;
  target?: { element: HTMLElement; fraction: number };
}

const travelTo = (from: DOMRect, target: DropEmojiOptions["target"]) => {
  if (target === undefined) return { dx: 0, dy: DROP_DISTANCE_PX };

  const to = target.element.getBoundingClientRect();
  const fraction = Math.min(Math.max(target.fraction, 0), 1);

  return {
    dx: to.left + fraction * to.width - (from.left + from.width / 2),
    dy: to.top + to.height / 2 - (from.top + from.height / 2),
  };
};

export const dropEmoji = ({ source, emoji, target }: DropEmojiOptions) => {
  if (window.matchMedia(REDUCED_MOTION_QUERY).matches) {
    return Promise.resolve();
  }

  const rect = source.getBoundingClientRect();
  const { dx, dy } = travelTo(rect, target);
  const { fontSize } = getComputedStyle(source);
  const clone = document.createElement("span");

  clone.textContent = emoji;
  clone.setAttribute("aria-hidden", "true");
  Object.assign(clone.style, {
    position: "fixed",
    left: `${rect.left}px`,
    top: `${rect.top}px`,
    width: `${rect.width}px`,
    height: `${rect.height}px`,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize,
    lineHeight: "1",
    pointerEvents: "none",
    zIndex: "60",
    // i18n-ignore: css property list
    willChange: "transform, opacity",
  });
  document.body.append(clone);

  const animation = clone.animate(
    [
      { transform: "translate(0, 0) scale(1)", opacity: 1 },
      { transform: `translate(${dx}px, ${dy}px) scale(0.6)`, opacity: 0 },
    ],
    { duration: DROP_DURATION_MS, easing: DROP_EASING, fill: "forwards" },
  );

  return animation.finished.then(
    () => clone.remove(),
    () => clone.remove(),
  );
};
