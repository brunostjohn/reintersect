import type { CallRecapAnchor } from "@reintersect/effect/schema/externalReferences";
import type { ReintersectCallData } from "./types";
import { m } from "@reintersect/copy/messages";
import { formatVideoTimestamp } from "@reintersect/effect/schema/videoMoments";
import { useReferenceDataAdapter } from "./dataAdapter";

export interface CallReferenceAnchorInput {
  readonly call: ReintersectCallData | undefined;
  readonly anchor: CallRecapAnchor | undefined;
}

export const useCallReferenceAnchor = (input: () => CallReferenceAnchorInput) => {
  const data = useReferenceDataAdapter();
  const current = $derived(input());
  const ended = $derived(current.call?.status === "ended" ? current.call : undefined);
  const seq = $derived(current.anchor?.kind === "segment" ? current.anchor.seq : undefined);

  const momentQuery = data?.useReintersectCallMoment?.(() =>
    ended && seq !== undefined
      ? {
          callId: ended.id,
          teamId: ended.teamId,
          transcriptVersion: ended.recapTranscriptVersion,
          seq,
        }
      : undefined,
  );
  const line = $derived.by(() => {
    if (ended === undefined || current.anchor === undefined) return undefined;
    if (current.anchor.kind === "message") return m.editor_references_call_anchor_message();
    if (current.anchor.kind === "summary") return m.editor_references_call_anchor_summary();

    const startMs = momentQuery?.current?.startMs;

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
