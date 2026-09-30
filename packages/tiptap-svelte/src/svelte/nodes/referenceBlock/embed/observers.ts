import type { Attachment } from "svelte/attachments";
import { createSubscriber } from "svelte/reactivity";

const NEAR_VIEWPORT_MARGIN = "600px 0px";

const DARK_THEME_CLASS = "dark";

const subscribeToTheme = createSubscriber((update) => {
  const observer = new MutationObserver(update);

  observer.observe(document.documentElement, { attributeFilter: ["class"] });
  observer.observe(document.body, { attributeFilter: ["class"] });

  return () => observer.disconnect();
});

export const documentTheme = () => {
  if (typeof document === "undefined") return "light";

  subscribeToTheme();
  const dark =
    document.documentElement.classList.contains(DARK_THEME_CLASS) ||
    document.body.classList.contains(DARK_THEME_CLASS);

  return dark ? "dark" : "light";
};

export const nearViewport =
  (onNear: () => void): Attachment<HTMLElement> =>
  (node) => {
    if (typeof IntersectionObserver === "undefined") {
      onNear();
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;

        observer.disconnect();
        onNear();
      },
      { rootMargin: NEAR_VIEWPORT_MARGIN },
    );

    observer.observe(node);

    return () => observer.disconnect();
  };
