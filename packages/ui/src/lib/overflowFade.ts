import type { Attachment } from "svelte/attachments";
import "./overflowFade.css";

const FADE_LENGTH = "28px";
const NONE = "0px";
const EPSILON_PX = 1;
const TOP_PROPERTY = "--overflow-fade-top";
const BOTTOM_PROPERTY = "--overflow-fade-bottom";

export const overflowFade: Attachment<HTMLElement> = (node) => {
  const update = () => {
    const canScrollUp = node.scrollTop > EPSILON_PX;
    const canScrollDown = node.scrollTop + node.clientHeight < node.scrollHeight - EPSILON_PX;

    node.style.setProperty(TOP_PROPERTY, canScrollUp ? FADE_LENGTH : NONE);
    node.style.setProperty(BOTTOM_PROPERTY, canScrollDown ? FADE_LENGTH : NONE);
  };

  const resize = new ResizeObserver(update);

  const observeContent = () => {
    resize.disconnect();
    resize.observe(node);
    for (const child of node.children) resize.observe(child);
    update();
  };

  const mutations = new MutationObserver(observeContent);

  observeContent();
  mutations.observe(node, { childList: true });
  node.addEventListener("scroll", update, { passive: true });

  return () => {
    resize.disconnect();
    mutations.disconnect();
    node.removeEventListener("scroll", update);
    node.style.removeProperty(TOP_PROPERTY);
    node.style.removeProperty(BOTTOM_PROPERTY);
  };
};
