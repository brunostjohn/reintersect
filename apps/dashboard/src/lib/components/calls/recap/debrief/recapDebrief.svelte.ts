import type { CallPromiseKeepOutcome } from "$lib/components/calls/types";
import type { DebriefKeepState, RecapDebriefInputs } from "./types";
import { queries } from "@reintersect/zero";
import { Array, Match, Option } from "effect";
import { SvelteMap } from "svelte/reactivity";
import { localDateKey } from "$lib/components/agents/newConversation/engine";
import { useZeroQuery } from "$lib/components/zero";
import {
  debriefMemoryIds,
  debriefSeqs,
  debriefView,
  freshDebrief,
  sourcesReady,
} from "./debriefModel";

const settledState = (outcome: CallPromiseKeepOutcome) =>
  Match.value(outcome).pipe(
    Match.when("kept", (): DebriefKeepState => "done"),
    Match.when("gone", (): DebriefKeepState => "gone"),
    Match.when("failed", (): DebriefKeepState => "failed"),
    Match.exhaustive,
  );

export class RecapDebrief {
  readonly #inputs: () => RecapDebriefInputs;
  readonly #row;
  readonly #sources;
  readonly #cited;
  readonly #states = new SvelteMap<string, DebriefKeepState>();
  readonly #today = localDateKey(Date.now());

  readonly #debrief = $derived.by(() =>
    Option.getOrNull(freshDebrief({ row: this.#row.current, summaryAt: this.#inputs().summaryAt })),
  );

  readonly #memoryIds = $derived(this.#debrief === null ? [] : debriefMemoryIds(this.#debrief));

  readonly #seqs = $derived(this.#debrief === null ? [] : debriefSeqs(this.#debrief));

  readonly #view = $derived.by(() => {
    const debrief = this.#debrief;
    const rows = this.#sources.current ?? [];
    const ids = this.#memoryIds;

    if (debrief === null) return null;
    if (!sourcesReady({ ids, complete: this.#sources.complete, rows })) return null;

    return Option.getOrNull(
      debriefView({ debrief, memories: rows, states: this.#states, today: this.#today }),
    );
  });

  readonly #times = $derived.by(
    () =>
      new Map(Array.map(this.#cited.current ?? [], ({ seq, startMs }) => [seq, startMs] as const)),
  );

  constructor(inputs: () => RecapDebriefInputs) {
    this.#inputs = inputs;
    this.#row = useZeroQuery(() => queries.calls.debrief({ callId: this.#inputs().callId }));
    this.#sources = useZeroQuery(() => {
      const { callId, teamId } = this.#inputs();

      return teamId === null || this.#memoryIds.length === 0
        ? undefined
        : queries.calls.debriefSources({ callId, teamId, memoryIds: this.#memoryIds });
    });
    this.#cited = useZeroQuery(() => {
      const { callId, teamId, transcriptVersion } = this.#inputs();

      return this.#seqs.length === 0
        ? undefined
        : queries.callRecap.citedSegments({ callId, teamId, transcriptVersion, seqs: this.#seqs });
    });
  }

  get view() {
    return this.#view;
  }

  get times() {
    return this.#times;
  }

  keep = async (memoryId: string) => {
    const { markKept } = this.#inputs();
    const state = this.#states.get(memoryId) ?? "idle";

    if (markKept === undefined) return;
    if (state !== "idle" && state !== "failed") return;

    this.#states.set(memoryId, "sending");

    const outcome = await markKept(memoryId).catch((): CallPromiseKeepOutcome => "failed");

    this.#states.set(memoryId, settledState(outcome));
  };
}
