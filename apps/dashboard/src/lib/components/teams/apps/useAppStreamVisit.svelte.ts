import { createId } from "@paralleldrive/cuid2";
import { mutators } from "@reintersect/zero";
import { APP_STREAM_MARK_SEEN_MAX_STREAMS } from "@reintersect/zero/mutations";
import { Array, Number, pipe } from "effect";
import { SvelteSet } from "svelte/reactivity";
import { useZeroMutation } from "$lib/components/zero";
import { useAppStartup } from "$lib/stores/appStartup.svelte";

interface AppStreamVisitSource {
  readonly teamId: string | null;
  readonly streams: ReadonlyArray<string> | null;
  readonly unseen: ReadonlyMap<string, number> | undefined;
  readonly throughActivityAt: number | null;
}

interface Baseline {
  readonly teamId: string;
  readonly counts: ReadonlyMap<string, number>;
}

export const useAppStreamVisit = (source: () => AppStreamVisitSource) => {
  const startup = useAppStartup();
  const markSeen = useZeroMutation(() => ({ mutator: mutators.appStream.markSeen }));

  const selected = new SvelteSet<string>();
  let baseline = $state.raw<Baseline | null>(null);

  const pending = $derived.by(() => {
    const { teamId, streams: chosen, unseen, throughActivityAt } = source();
    if (teamId === null || unseen === undefined) return;

    const streams = pipe(
      [...unseen],
      Array.filter(([id, count]) => count > 0 && (chosen === null || chosen.includes(id))),
      Array.map(([id]) => id),
      Array.take(APP_STREAM_MARK_SEEN_MAX_STREAMS),
    );
    const sum = Number.sumAll(streams.map((id) => unseen.get(id) ?? 0));

    return {
      key: `${teamId}:${chosen?.join(",") ?? "all"}:${sum}:${throughActivityAt}`,
      teamId,
      streams,
      throughActivityAt,
    };
  });

  const marked: { key: string | null } = { key: null };

  $effect.pre(() => {
    const { teamId, streams, unseen } = source();
    if (teamId === null) return;

    for (const stream of streams ?? []) selected.add(`${teamId}:${stream}`);
    if (unseen !== undefined && baseline?.teamId !== teamId) {
      baseline = { teamId, counts: new Map(unseen) };
    }
  });

  $effect(() => {
    if (startup?.pending) return;

    const next = pending;
    if (next === undefined) return;
    if (next.streams.length === 0) {
      marked.key = next.key;
      return;
    }
    if (next.throughActivityAt === null || next.key === marked.key) return;

    marked.key = next.key;
    void markSeen.mutate({
      teamId: next.teamId,
      streams: next.streams.map((appStreamId) => ({ appStreamId, id: createId() })),
      throughActivityAt: Math.floor(next.throughActivityAt),
    });
  });

  return {
    countFor: (id: string) => {
      const { teamId, unseen } = source();
      if (selected.has(`${teamId}:${id}`)) return 0;

      const held = baseline?.teamId === teamId ? baseline.counts.get(id) : undefined;

      return Math.max(held ?? 0, unseen?.get(id) ?? 0);
    },
  };
};
