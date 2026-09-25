import type { QueuedMessageItem } from "$lib/components/agents/hooks";
import { m } from "@reintersect/copy/messages";

export const MAX_DRAG_LABEL_CHARS = 60;

interface QueueDragLabelOptions {
  readonly kind: QueuedMessageItem["kind"];
  readonly text: string;
  readonly attachmentCount: number;
}

export const queueDragLabel = ({ kind, text, attachmentCount }: QueueDragLabelOptions) => {
  if (kind === "Compact") return m.agents_slash_compact_title();

  const collapsed = text.replace(/\s+/gu, " ").trim();

  if (collapsed.length > MAX_DRAG_LABEL_CHARS) {
    return `${collapsed.slice(0, MAX_DRAG_LABEL_CHARS).trimEnd()}…`;
  }

  if (collapsed.length > 0) return collapsed;
  if (attachmentCount === 1) return m.agents_queue_queued_file();
  if (attachmentCount > 1) return m.agents_queue_queued_files({ count: attachmentCount });

  return m.agents_queue_queued_message();
};
