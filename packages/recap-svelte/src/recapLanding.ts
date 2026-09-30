import { Array, Option } from "effect";
import { RECAP_TARGET_ATTRIBUTE } from "./recapTarget";

const LANDING_TIMEOUT_MS = 10_000;

const NAVIGATION_TARGET_ATTRIBUTE = "data-navigation-target";

const PERMALINK_RING_ATTRIBUTE = "data-permalink-ring";

const HALO_STYLE =
  "position:absolute;inset:-0.5rem -0.75rem;border-radius:0.5rem;pointer-events:none";

export const recapTargetIn = (root: Element, key: string) =>
  Array.findFirst(
    root.querySelectorAll<HTMLElement>(`[${RECAP_TARGET_ATTRIBUTE}]`),
    (element) => element.getAttribute(RECAP_TARGET_ATTRIBUTE) === key,
  );

const ringTarget = (target: HTMLElement) => {
  const halo = target.ownerDocument.createElement("span");

  halo.setAttribute(PERMALINK_RING_ATTRIBUTE, "");
  halo.setAttribute("aria-hidden", "true");
  halo.style.cssText = HALO_STYLE;
  target.setAttribute(NAVIGATION_TARGET_ATTRIBUTE, "");
  target.append(halo);
  target.scrollIntoView({ block: "center" });

  return () => {
    halo.remove();
    target.removeAttribute(NAVIGATION_TARGET_ATTRIBUTE);
  };
};

interface RecapLandingOptions {
  readonly root: HTMLElement;
  readonly key: string;
}

export const landOnRecapTarget = ({ root, key }: RecapLandingOptions) => {
  const view = root.ownerDocument.defaultView;

  if (view === null) return () => undefined;

  const landing: { frame: number; release: () => void } = { frame: 0, release: () => undefined };

  const land = () => {
    const found = recapTargetIn(root, key);

    if (Option.isNone(found)) return;

    observer.disconnect();
    view.clearTimeout(timer);
    landing.frame = view.requestAnimationFrame(() => {
      landing.release = ringTarget(found.value);
    });
  };

  const observer = new view.MutationObserver(land);
  const timer = view.setTimeout(() => observer.disconnect(), LANDING_TIMEOUT_MS);

  observer.observe(root, { childList: true, subtree: true });
  land();

  return () => {
    observer.disconnect();
    view.clearTimeout(timer);
    view.cancelAnimationFrame(landing.frame);
    landing.release();
  };
};
