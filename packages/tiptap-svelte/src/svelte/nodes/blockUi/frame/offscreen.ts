import type { Attachment } from "svelte/attachments";

const OFFSCREEN_ATTRIBUTE = "data-offscreen";

const observerState: { observer?: IntersectionObserver } = {};

const sharedObserver = () => {
  observerState.observer ??= new IntersectionObserver((entries) => {
    for (const entry of entries) {
      entry.target.toggleAttribute(OFFSCREEN_ATTRIBUTE, !entry.isIntersecting);
    }
  });

  return observerState.observer;
};

export const markOffscreen: Attachment<HTMLElement> = (element) => {
  if (typeof IntersectionObserver === "undefined") return;

  const observer = sharedObserver();

  observer.observe(element);

  return () => {
    observer.unobserve(element);
    element.removeAttribute(OFFSCREEN_ATTRIBUTE);
  };
};
