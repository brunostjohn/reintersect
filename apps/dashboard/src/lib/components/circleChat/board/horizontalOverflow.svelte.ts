import type { Attachment } from "svelte/attachments";

const EDGE_EPSILON_PX = 1;

export class HorizontalOverflow {
  #start = $state(false);
  #end = $state(false);

  get start() {
    return this.#start;
  }

  get end() {
    return this.#end;
  }

  attach: Attachment<HTMLElement> = (node) => {
    const measure = () => {
      this.#start = node.scrollLeft > EDGE_EPSILON_PX;
      this.#end = node.scrollLeft + node.clientWidth < node.scrollWidth - EDGE_EPSILON_PX;
    };
    const resize = new ResizeObserver(measure);
    const observeContent = () => {
      resize.disconnect();
      resize.observe(node);

      for (const child of node.children) resize.observe(child);

      measure();
    };
    const mutations = new MutationObserver(observeContent);

    observeContent();
    mutations.observe(node, { childList: true });
    node.addEventListener("scroll", measure, { passive: true });

    return () => {
      resize.disconnect();
      mutations.disconnect();
      node.removeEventListener("scroll", measure);
    };
  };
}
