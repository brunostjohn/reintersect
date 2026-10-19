import { m } from "@reintersect/copy/messages";
import { chatMessagePath } from "@reintersect/effect/schema";
import { toast } from "svelte-sonner";

interface PaneMessageLinkOptions {
  readonly teamSlug: string;
  readonly messageId: string;
}

export const copyPaneMessageLink = (options: PaneMessageLinkOptions) => {
  const href = new URL(chatMessagePath(options), window.location.origin).toString();

  const copying = navigator.clipboard.writeText(href);
  void copying.catch(() => toast.error(m.common_feedback_couldnt_copy_link()));

  return copying;
};
