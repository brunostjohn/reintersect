import type { MentionAdapter, MentionSuggestionItem } from "@reintersect/tiptap-svelte";
import type { RosterMention, RosterMentionCandidate } from "./rosterMentions";
import { m } from "@reintersect/copy/messages";
import { setMentionAdapter, useOptionalMentionAdapter } from "@reintersect/tiptap-svelte";
import { Effect, Exit, Option } from "effect";
import { toast } from "svelte-sonner";
import { analytics } from "$lib/analytics";
import { ConnectRPCClient } from "$lib/components/connect/connectRpc";
import { useZero } from "$lib/components/zero";
import { loadRosterMentions } from "./loadRosterMentions";
import { isRosterMention, mergeRosterMentions, parseRosterMentionId } from "./rosterMentions";

type RosterZero = NonNullable<ReturnType<typeof useZero>["current"]>;

const pickRosterMention = Effect.fn("mentions.pickRosterMention")(function* ({
  provider,
  peerId,
  externalUserId,
}: RosterMention) {
  const client = yield* ConnectRPCClient;

  const { actorId, kind } = yield* client.EnsureRosterActor({ peerId, externalUserId });

  analytics.capture("connect_roster_mention_picked", {
    provider,
    target_peer_id: peerId,
    target_kind: kind,
  });

  return actorId;
});

const searchesPeople = (types: ReadonlyArray<string> | undefined) =>
  types === undefined || types.length === 0 || types.includes("person");

interface RosterMentionAdapterOptions {
  readonly parent: MentionAdapter;
  readonly teamId: () => string | null | undefined;
  readonly zero: () => RosterZero | null | undefined;
}

interface RosterSearchOptions {
  readonly query: string;
  readonly signal: AbortSignal | undefined;
  readonly onResults: (candidates: ReadonlyArray<RosterMentionCandidate>) => Promise<void>;
}

export const rosterMentionAdapter = ({
  parent,
  teamId,
  zero,
}: RosterMentionAdapterOptions): MentionAdapter => {
  const rosterCandidates = async (options: RosterSearchOptions) => {
    const client = zero();
    const circleId = teamId();

    if (!(client && circleId)) return [];

    const candidates = await Effect.runPromise(
      Effect.promise(() =>
        loadRosterMentions({
          client,
          circleId,
          ...options,
          onResults: async (partial) => {
            if (teamId() === circleId) await options.onResults(partial);
          },
        }),
      ),
      { signal: options.signal },
    );

    return teamId() === circleId ? candidates : [];
  };

  const pick = async (item: MentionSuggestionItem, mention: RosterMention) => {
    const exit = await Effect.runPromiseExit(
      pickRosterMention(mention).pipe(Effect.provide(ConnectRPCClient.Default)),
    );

    return Exit.match(exit, {
      onSuccess: (actorId): MentionSuggestionItem | undefined => ({ ...item, id: actorId }),
      onFailure: () => {
        toast.error(m.connect_roster_mention_failed({ name: item.text }));

        return undefined;
      },
    });
  };

  return {
    ...parent,
    search: async (query, options) => {
      const trimmed = query.trim();
      const circleId = teamId();
      const parentResults = parent.search(query, options).then((items) => {
        if (!options?.signal?.aborted) options?.onResults?.(items);
        return items;
      });
      const [finalItems, finalCandidates] = await Promise.all([
        parentResults,
        searchesPeople(options?.types)
          ? rosterCandidates({
              query: trimmed,
              signal: options?.signal,
              onResults: async (candidates) => {
                const items = await parentResults;

                if (!options?.signal?.aborted && teamId() === circleId) {
                  options?.onResults?.(mergeRosterMentions({ items, candidates, query: trimmed }));
                }
              },
            }).catch(() => [])
          : [],
      ]);

      return mergeRosterMentions({
        items: finalItems,
        candidates: finalCandidates,
        query: trimmed,
      });
    },
    resolveItem: (item) =>
      parseRosterMentionId(item.id).pipe(
        Option.filter(() => item.type === "person"),
        Option.match({
          onNone: () => parent.resolveItem?.(item),
          onSome: (mention) => pick(item, mention),
        }),
      ),
    onSelect: (item, query) => {
      if (isRosterMention(item)) return;

      parent.onSelect?.(item, query);
    },
  };
};

export const provideRosterMentions = (teamId: () => string | null | undefined) => {
  const parent = useOptionalMentionAdapter();
  const z = useZero();

  if (parent === undefined) return;

  setMentionAdapter(rosterMentionAdapter({ parent, teamId, zero: () => z.current }));
};
