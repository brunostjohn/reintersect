import type { UnseenTargetsOptions } from "./unseen";
import { queries } from "@reintersect/zero";
import { Number } from "effect";
import { untrack } from "svelte";
import { SvelteMap } from "svelte/reactivity";
import { useZeroQuery } from "$lib/components/zero";
import { UNSEEN_COUNT_LIMIT, unseenTargets } from "./unseen";

interface AppStreamUnseenSource extends Omit<UnseenTargetsOptions, "myMembershipCreatedAt"> {
  readonly teamId: string | null;
  readonly myMembershipCreatedAt: number | null;
}

interface UnseenTarget {
  readonly teamId: string;
  readonly appStreamId: string;
  readonly after: number;
}

interface UnseenEntry {
  readonly query: { readonly current: ReadonlyArray<unknown>; readonly complete: boolean };
  readonly dispose: () => void;
}

export const useAppStreamUnseen = (source: () => AppStreamUnseenSource) => {
  const entries = new SvelteMap<string, UnseenEntry>();

  const targets = $derived.by(() => {
    const { teamId, myMembershipCreatedAt, ...options } = source();
    if (teamId === null || myMembershipCreatedAt === null) return new Map<string, UnseenTarget>();

    return new Map(
      unseenTargets({ ...options, myMembershipCreatedAt }).map(({ id, after }) => [
        `${teamId}:${id}`,
        { teamId, appStreamId: id, after },
      ]),
    );
  });
  const counts = $derived(
    new Map(
      [...targets].map(([key, { appStreamId }]) => [
        appStreamId,
        Math.min(entries.get(key)?.query.current.length ?? 0, UNSEEN_COUNT_LIMIT),
      ]),
    ),
  );
  const complete = $derived(
    source().myMembershipCreatedAt !== null &&
      [...targets.keys()].every((key) => entries.get(key)?.query.complete === true),
  );

  const mount = (key: string) => {
    const holder: { query?: UnseenEntry["query"] } = {};
    const dispose = $effect.root(() => {
      holder.query = useZeroQuery(() => {
        const target = targets.get(key);

        return target === undefined
          ? undefined
          : queries.appStreams.unseenConversations({ ...target, limit: UNSEEN_COUNT_LIMIT });
      });
    });

    if (holder.query !== undefined) entries.set(key, { query: holder.query, dispose });
  };

  $effect(() => {
    const keys = targets;

    untrack(() => {
      for (const [key, entry] of entries) {
        if (keys.has(key)) continue;

        entry.dispose();
        entries.delete(key);
      }
      for (const key of keys.keys()) {
        if (!entries.has(key)) mount(key);
      }
    });
  });

  $effect(() => () => {
    for (const entry of untrack(() => [...entries.values()])) entry.dispose();
  });

  return {
    get counts() {
      return counts;
    },
    get total() {
      return Number.sumAll(counts.values());
    },
    get complete() {
      return complete;
    },
    countFor: (id: string) => counts.get(id) ?? 0,
  };
};
