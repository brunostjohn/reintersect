import type { Attachment } from "svelte/attachments";

export const STORY_GATE_LEAD_ATTRIBUTE = "data-story-gate-lead";

const CHROME_SELECTOR = "[data-anchor-skip], [data-rei-copy-ignore], [aria-hidden='true']";

const LEADING_SPACE = /^\s/;

const isChrome = (root: HTMLElement, text: Node) => {
  const chrome = text.parentElement?.closest(CHROME_SELECTOR);

  return chrome ? root.contains(chrome) : false;
};

const startsWithSpace = (root: HTMLElement) => {
  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (text) =>
      text.nodeValue === "" || isChrome(root, text)
        ? NodeFilter.FILTER_REJECT
        : NodeFilter.FILTER_ACCEPT,
  });

  return LEADING_SPACE.test(walker.nextNode()?.nodeValue ?? "");
};

export const markLeadingSpace: Attachment<HTMLElement> = (element) => {
  const update = () => element.toggleAttribute(STORY_GATE_LEAD_ATTRIBUTE, startsWithSpace(element));
  const observer = new MutationObserver(update);

  update();
  observer.observe(element, { characterData: true, childList: true, subtree: true });

  return () => observer.disconnect();
};
