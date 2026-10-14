import { SlotIntent } from "$lib/prefetches/slotIntent.svelte";

export interface PaneIntentTarget {
  readonly postId: string;
  readonly replyId?: string;
}

export type PaneIntent = SlotIntent<PaneIntentTarget>;

export const createPaneIntent = (): PaneIntent =>
  new SlotIntent<PaneIntentTarget>(({ postId, replyId }) => `${postId}:${replyId ?? ""}`);
