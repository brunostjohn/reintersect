import type { Attachment } from "svelte/attachments";

type VisibilityCallback = (visible: boolean) => void;

const callbacks = new Map<Element, VisibilityCallback>();

const observerState: { observer?: IntersectionObserver } = {};

const sharedObserver = () => {
  observerState.observer ??= new IntersectionObserver(
    (entries) => {
      for (const entry of entries) callbacks.get(entry.target)?.(entry.isIntersecting);
    },
    { root: null, threshold: 0 },
  );

  return observerState.observer;
};

export const inViewport =
  (onChange: VisibilityCallback): Attachment<HTMLElement> =>
  (element) => {
    if (typeof IntersectionObserver === "undefined") {
      onChange(true);
      return;
    }

    const observer = sharedObserver();
    callbacks.set(element, onChange);
    observer.observe(element);

    return () => {
      callbacks.delete(element);
      observer.unobserve(element);
    };
  };
