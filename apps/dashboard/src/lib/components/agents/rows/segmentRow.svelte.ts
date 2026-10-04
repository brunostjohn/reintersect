import type { LiveSegmentRow } from "$lib/components/agents/live";
import type { AgentSegmentRow } from "$lib/components/agents/model";
import type { TurnView } from "$lib/components/agents/turns";
import { Array } from "effect";
import { provideDisclosureScope } from "$lib/components/agents/disclosure";
import {
  setAttachmentContext,
  setCitationContext,
  setPreviewConversationContext,
} from "$lib/components/agents/mdx";
import { assistantTranscriptSummary } from "$lib/components/agents/model";

export const SEGMENT_ROW_CLASS =
  "mx-auto isolate flex min-h-2 w-full max-w-3xl flex-col px-0 md:px-[var(--agent-row-inset,1.5rem)]";

const CONTENT_KINDS: ReadonlySet<string> = new Set(["text", "error", "update", "outcome"]);

interface SegmentContextSources {
  conversationId: string | undefined;
  turn: TurnView;
  segment: Pick<AgentSegmentRow, "assistantMessageId" | "anchor" | "assistantMessage">;
}

export const provideSegmentContexts = (sources: () => SegmentContextSources) => {
  const current = $derived(sources());
  const rowMessage = $derived(
    current.turn.message === undefined
      ? (current.segment.assistantMessage ?? undefined)
      : undefined,
  );
  const citations = $derived(
    rowMessage === undefined
      ? current.turn.citations
      : new Map(
          Array.map(
            assistantTranscriptSummary(rowMessage)?.citations ?? [],
            (source) => [source.url, source] as const,
          ),
        ),
  );
  const attachments = $derived(
    rowMessage === undefined ? current.turn.attachments : (rowMessage.attachments ?? []),
  );

  provideDisclosureScope(() => `${current.segment.assistantMessageId}:${current.segment.anchor}`);
  setCitationContext(() => citations);
  setAttachmentContext(() => attachments);
  setPreviewConversationContext(() => current.conversationId);
};

interface TurnContentOptions {
  turn: Pick<TurnView, "messageId" | "summary">;
  tailRows: readonly LiveSegmentRow[];
}

export const turnHasRenderedContent = ({ turn, tailRows }: TurnContentOptions) => {
  const { summary } = turn;

  if (summary?.lastText != null || summary?.outcome != null || summary?.latestProgress != null) {
    return true;
  }
  if (summary?.lastSegment != null && CONTENT_KINDS.has(summary.lastSegment.kind)) return true;

  return Array.some(
    tailRows,
    ({ assistantSegment }) =>
      assistantSegment.assistantMessageId === turn.messageId &&
      (CONTENT_KINDS.has(assistantSegment.kind) || (assistantSegment.summary?.itemCount ?? 0) > 0),
  );
};
