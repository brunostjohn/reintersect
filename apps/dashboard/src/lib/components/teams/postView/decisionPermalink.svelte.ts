import type { Attachment } from "svelte/attachments";
import { parseDecisionPermalinkHash } from "@reintersect/effect/schema";
import { page } from "$app/state";

export const useDecisionPermalink = (hasDecision: () => boolean) => {
  const target = $derived(hasDecision() ? parseDecisionPermalinkHash(page.url.hash) : undefined);

  const scroll: Attachment<HTMLElement> = (element) => {
    if (target === undefined) return;

    element.scrollIntoView({ block: "center" });
  };

  return {
    get scroll() {
      return scroll;
    },
  };
};
