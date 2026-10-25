import type { Attachment } from "svelte/attachments";

export const dropIn: Attachment<HTMLElement> = (node) => {
  node.dataset.armed = "";

  const observer = new IntersectionObserver(
    ([entry]) => {
      if (!entry?.isIntersecting) return;

      observer.disconnect();
      node.dataset.play = "";
    },
    { rootMargin: "0px 0px -25% 0px" },
  );

  observer.observe(node);
  return () => observer.disconnect();
};
