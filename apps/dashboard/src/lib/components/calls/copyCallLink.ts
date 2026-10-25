import type { CallLinkSource } from "./callRecord";
import { m } from "@reintersect/copy/messages";
import { copyTextToClipboard } from "@reintersect/ui";
import { toast } from "svelte-sonner";
import { analytics } from "$lib/analytics";
import { guestCallUrl } from "./callPaths";

export interface CopyCallLinkOptions {
  readonly callId: string;
  readonly postId: string;
  readonly shareToken: string;
  readonly source: CallLinkSource;
}

export const copyCallLink = async ({ callId, postId, shareToken, source }: CopyCallLinkOptions) => {
  try {
    await copyTextToClipboard(guestCallUrl(window.location.origin, shareToken));
    analytics.capture("call_link_copied", { call_id: callId, post_id: postId, source });
  } catch {
    toast.error(m.calls_copy_link_failed());
  }
};
