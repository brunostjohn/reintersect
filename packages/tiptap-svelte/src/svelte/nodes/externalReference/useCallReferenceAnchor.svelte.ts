import type { CallRecapAnchor } from "@reintersect/effect/schema/externalReferences";
import { m } from "@reintersect/copy/messages";
import { formatVideoTimestamp } from "@reintersect/effect/schema/videoMoments";
import { queries } from "@reintersect/zero";
import { useZeroQuery } from "@reintersect/zero-svelte";

export interface AnchoredCall {
  readonly id: string;
  readonly teamId: string;
  readonly status: string;
  readonly transcriptVersion: number;
  readonly summaryTranscriptVersion?: number | null;
}

export interface CallReferenceAnchorInput {
  readonly call: AnchoredCall | undefined;
  readonly anchor: CallRecapAnchor | undefined;
}

export const useCallReferenceAnchor = (input: () => CallReferenceAnchorInput) => {
  const current = $derived(input());
  const ended = $derived(current.call?.status === "ended" ? current.call : undefined);
  const seq = $derived(current.anchor?.kind === "segment" ? current.anchor.seq : undefined);

  const segmentQuery = useZeroQuery(() =>
    ended && seq !== undefined
      ? queries.callRecap.transcriptSegment({
          callId: ended.id,
          teamId: ended.teamId,
          transcriptVersion: ended.summaryTranscriptVersion ?? ended.transcriptVersion,
          seq,
        })
      : undefined,
  );
  const line = $derived.by(() => {
    if (ended === undefined || current.anchor === undefined) return undefined;
    if (current.anchor.kind === "message") return m.editor_references_call_anchor_message();
    if (current.anchor.kind === "summary") return m.editor_references_call_anchor_summary();

    const startMs = segmentQuery.current?.startMs;

    return startMs === undefined
      ? undefined
      : m.editor_references_call_anchor_moment({ time: formatVideoTimestamp(startMs) });
  });

  return {
    get line() {
      return line;
    },
  };
};
