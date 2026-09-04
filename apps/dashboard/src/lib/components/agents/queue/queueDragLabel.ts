import type { QueuedMessageItem } from "$lib/components/agents/hooks";

export const MAX_DRAG_LABEL_CHARS = 60;

interface QueueDragLabelOptions {
  readonly kind: QueuedMessageItem["kind"];
  readonly text: string;
  readonly attachmentCount: number;
}

export const queueDragLabel = ({ kind, text, attachmentCount }: QueueDragLabelOptions) => {
  if (kind === "Compact") return "Compact context";

  const collapsed = text.replace(/\s+/gu, " ").trim();

  if (collapsed.length > MAX_DRAG_LABEL_CHARS) {
    return `${collapsed.slice(0, MAX_DRAG_LABEL_CHARS).trimEnd()}…`;
  }

  if (collapsed.length > 0) return collapsed;
  if (attachmentCount === 1) return "Queued file";
  if (attachmentCount > 1) return `${attachmentCount} queued files`;

  return "Queued message";
};
