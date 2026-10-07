import type { MentionAdapter, MentionSuggestionItem } from "@reintersect/tiptap-svelte";
import type { RosterMention, RosterMentionCandidate } from "./rosterMentions";
import { m } from "@reintersect/copy/messages";
import { setMentionAdapter, useOptionalMentionAdapter } from "@reintersect/tiptap-svelte";
import { queries } from "@reintersect/zero";
import { SEARCH_TERM_MAX_LENGTH } from "@reintersect/zero/helpers";
import { Effect, Exit, Option } from "effect";
import { toast } from "svelte-sonner";
import { analytics } from "$lib/analytics";
import { ConnectRPCClient } from "$lib/components/connect/connectRpc";
import { chatRosterPeers, liveChatRosterPeer } from "$lib/components/connect/roster/rosterPeers";
import { useZero } from "$lib/components/zero";
import { MENTION_FEDERATION_LIMIT } from "$lib/search/meiliQueries";
import {
  isRosterMention,
  mergeRosterMentions,
  parseRosterMentionId,
  rosterMentionCandidates,
} from "./rosterMentions";

type RosterZero = NonNullable<ReturnType<typeof useZero>["current"]>;

const ROSTER_SEARCH_TTL = "10s";

const ROSTER_POOL_TTL = "5m";

const ROSTER_POOL_LIMIT = 200;

const ROSTER_GRACE_MS = 150;

const pickRosterMention = Effect.fn("mentions.pickRosterMention")(function* ({
  provider,
  peerId,
  externalUserId,
}: RosterMention) {
  const client = yield* ConnectRPCClient;

  const { actorId } = yield* client.EnsureRosterActor({ peerId, externalUserId });

  analytics.capture("connect_roster_mention_picked", { provider, target_peer_id: peerId });

  return actorId;
});

const searchesPeople = (types: ReadonlyArray<string> | undefined) =>
  types === undefined || types.length === 0 || types.includes("person");

const graceOver = (signal: AbortSignal | undefined) =>
  new Promise<void>((resolve) => {
    if (signal?.aborted) {
      resolve();
      return;
    }

    const timer = setTimeout(resolve, ROSTER_GRACE_MS);

    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });

interface RowsMatchingOptions<Row extends { readonly displayName: string }> {
  readonly rows: ReadonlyArray<Row>;
  readonly query: string;
}

const rowsMatching = <Row extends { readonly displayName: string }>({
  rows,
  query,
}: RowsMatchingOptions<Row>) => {
  const needle = query.toLocaleLowerCase();

  return rows
    .filter(({ displayName }) => displayName.toLocaleLowerCase().includes(needle))
    .slice(0, MENTION_FEDERATION_LIMIT);
};

interface RosterSearch {
  readonly query: string;
  readonly signal: AbortSignal | undefined;
}

interface RosterMentionAdapterOptions {
  readonly parent: MentionAdapter;
  readonly teamId: () => string | null | undefined;
  readonly zero: () => RosterZero | null | undefined;
}

export const rosterMentionAdapter = ({
  parent,
  teamId,
  zero,
}: RosterMentionAdapterOptions): MentionAdapter => {
  const rosterCandidates = async ({
    query,
    signal,
  }: RosterSearch): Promise<ReadonlyArray<RosterMentionCandidate>> => {
    const client = zero();
    const circleId = teamId();

    if (!(client && circleId) || signal?.aborted) return [];
    if (query.length === 0 || query.length > SEARCH_TERM_MAX_LENGTH) return [];

    const circlePeers = queries.connect.forCircle({ teamId: circleId });
    const own =
      (await client.run(circlePeers, { type: "unknown" })) ??
      (await client.run(circlePeers, { type: "complete", ttl: ROSTER_SEARCH_TTL }));
    const peer = liveChatRosterPeer(
      chatRosterPeers({ ownStatus: own?.status, peers: own?.connection?.peers ?? [] }),
    );

    if (peer === undefined || signal?.aborted) return [];

    const request = queries.connect.roster({
      teamId: circleId,
      peerId: peer.id,
      search: query,
      limit: MENTION_FEDERATION_LIMIT,
    });
    const pool = queries.connect.roster({
      teamId: circleId,
      peerId: peer.id,
      limit: ROSTER_POOL_LIMIT,
    });

    client.preload(pool, { ttl: ROSTER_POOL_TTL });

    const rows = await Promise.race([
      client.run(request, { type: "complete", ttl: ROSTER_SEARCH_TTL }),
      graceOver(signal).then(async () =>
        rowsMatching({ rows: await client.run(pool, { type: "unknown" }), query }),
      ),
    ]);

    if (signal?.aborted || teamId() !== circleId) return [];

    return rosterMentionCandidates({ peer, rows });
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
      const [items, candidates] = await Promise.all([
        parent.search(query, options),
        searchesPeople(options?.types)
          ? rosterCandidates({ query: trimmed, signal: options?.signal }).catch(() => [])
          : [],
      ]);

      return mergeRosterMentions({ items, candidates, query: trimmed });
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
