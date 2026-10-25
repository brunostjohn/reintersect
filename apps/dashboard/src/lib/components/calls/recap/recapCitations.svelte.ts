import type { CallSummary } from "@reintersect/calls";
import type { CallRecord } from "$lib/components/calls/callRecord";
import { queries } from "@reintersect/zero";
import { Array } from "effect";
import { useZeroQuery } from "$lib/components/zero";
import { recapProbableRefs } from "./recapModel";
import { summaryCiteSeqs } from "./recapRows";

interface RecapCitationsInputs {
  readonly callId: string;
  readonly teamId: string | null;
  readonly call: Pick<CallRecord, "status" | "participants"> | null;
  readonly transcriptVersion: number;
  readonly summary: CallSummary | null;
}

export const useRecapCitations = (inputs: () => RecapCitationsInputs) => {
  const seqs = $derived(summaryCiteSeqs(inputs().summary));
  const cited = useZeroQuery(() => {
    const { callId, teamId, call, transcriptVersion } = inputs();

    return call?.status === "ended" && seqs.length > 0
      ? queries.callRecap.citedSegments({ callId, teamId, transcriptVersion, seqs })
      : undefined;
  });

  const times = $derived(
    new Map(Array.map(cited.current ?? [], ({ seq, startMs }) => [seq, startMs] as const)),
  );
  const probableRefs = $derived(
    recapProbableRefs({
      participants: inputs().call?.participants ?? [],
      summary: inputs().summary,
      segments: cited.current ?? [],
    }),
  );

  return {
    get times() {
      return times;
    },
    get probableRefs() {
      return probableRefs;
    },
  };
};
