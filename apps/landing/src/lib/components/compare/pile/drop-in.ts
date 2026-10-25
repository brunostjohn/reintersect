import type { Attachment } from "svelte/attachments";

const PLAY_LINE = 0.75;

export const dropIn: Attachment<HTMLElement> = (node) => {
  if (node.getBoundingClientRect().top < window.innerHeight * PLAY_LINE) return;

  node.dataset.armed = "";

  const release = () => {
    window.removeEventListener("resize", release);
    node.style.removeProperty("height");
  };

  const observer = new IntersectionObserver(
    ([entry]) => {
      if (!entry?.isIntersecting) return;

      observer.disconnect();
      node.style.height = `${node.getBoundingClientRect().height}px`;
      window.addEventListener("resize", release);
      node.dataset.play = "";
      const landings = node.getAnimations({ subtree: true }).map(({ finished }) => finished);
      void Promise.allSettled(landings).then(release);
    },
    { rootMargin: "0px 0px -25% 0px" },
  );

  observer.observe(node);
  return () => {
    observer.disconnect();
    release();
  };
};
