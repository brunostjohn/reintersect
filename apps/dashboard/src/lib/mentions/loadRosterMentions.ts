import type { useZero } from "$lib/components/zero";
import type { RosterMentionCandidate } from "./rosterMentions";
import { CONNECT_RECEIVING_PEER_STATUSES } from "@reintersect/effect/schema";
import { queries } from "@reintersect/zero";
import { SEARCH_TERM_MAX_LENGTH } from "@reintersect/zero/helpers";
import { Array, Effect } from "effect";
import { chatRosterPeers } from "$lib/components/connect/roster/rosterPeers";
import { MENTION_FEDERATION_LIMIT } from "$lib/search/meiliQueries";
import {
  rosterMentionCandidates,
  rosterMentionId,
  userGroupMentionCandidates,
} from "./rosterMentions";

const ROSTER_SEARCH_TTL = "10s";

const ROSTER_POOL_TTL = "5m";

const ROSTER_POOL_LIMIT = 200;

const ROSTER_GRACE_MS = 150;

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

interface LoadRosterMentionsOptions {
  readonly client: NonNullable<ReturnType<typeof useZero>["current"]>;
  readonly circleId: string;
  readonly query: string;
  readonly signal: AbortSignal | undefined;
  readonly onResults?: (candidates: ReadonlyArray<RosterMentionCandidate>) => Promise<void>;
}

export const loadRosterMentions = async ({
  client,
  circleId,
  query,
  signal,
  onResults,
}: LoadRosterMentionsOptions): Promise<ReadonlyArray<RosterMentionCandidate>> => {
  if (signal?.aborted || query.length === 0 || query.length > SEARCH_TERM_MAX_LENGTH) return [];

  const circlePeers = queries.connect.forCircle({ teamId: circleId });
  const own =
    (await client.run(circlePeers, { type: "unknown" })) ??
    (await client.run(circlePeers, { type: "complete", ttl: ROSTER_SEARCH_TTL }));

  if (!(own && Array.contains(CONNECT_RECEIVING_PEER_STATUSES, own.status)) || signal?.aborted)
    return [];

  const peers = own.connection?.peers ?? [];
  const chatPeers = chatRosterPeers({ ownStatus: own.status, peers }).filter(({ live }) => live);
  const reiPeers = peers.filter(
    (peer) =>
      peer.kind === "reintersect" &&
      peer.teamId !== circleId &&
      Array.contains(CONNECT_RECEIVING_PEER_STATUSES, peer.status),
  );
  const results = new Map<string, ReadonlyArray<RosterMentionCandidate>>();
  const publish = async (peerId: string, candidates: ReadonlyArray<RosterMentionCandidate>) => {
    if (signal?.aborted) return;

    results.set(peerId, candidates);
    await onResults?.([...results.values()].flat());
  };
  const peerResults = await Promise.all([
    ...chatPeers
      .map(async (peer) => {
        const request = queries.connect.mentionRoster({
          teamId: circleId,
          peerId: peer.id,
          search: query,
          limit: MENTION_FEDERATION_LIMIT,
        });
        const pool = queries.connect.mentionRoster({
          teamId: circleId,
          peerId: peer.id,
          limit: ROSTER_POOL_LIMIT,
        });

        client.preload(pool, { ttl: ROSTER_POOL_TTL });

        const complete = client.run(request, { type: "complete", ttl: ROSTER_SEARCH_TTL });
        const rows = await Promise.race([
          complete,
          Effect.runPromise(Effect.sleep(ROSTER_GRACE_MS), { signal }).then(async () => {
            if (signal?.aborted) return [];

            return rowsMatching({
              rows: await client.run(pool, { type: "unknown" }),
              query,
            });
          }),
        ]);

        const candidates = rosterMentionCandidates({ peer, rows });

        await publish(peer.id, candidates);

        const syncedRows = await complete;
        const syncedCandidates = rosterMentionCandidates({ peer, rows: syncedRows });

        if (syncedRows !== rows) await publish(peer.id, syncedCandidates);
        return syncedCandidates;
      })
      .map((request) => request.catch(() => [])),
    ...chatPeers
      .filter(({ provider }) => provider === "slack")
      .map(async (peer) => {
        const groups = await client.run(
          queries.connect.userGroups({
            teamId: circleId,
            peerId: peer.id,
            search: query,
            limit: MENTION_FEDERATION_LIMIT,
          }),
          { type: "complete", ttl: ROSTER_SEARCH_TTL },
        );
        const candidates = userGroupMentionCandidates({ peer, groups });

        await publish(`${peer.id}:groups`, candidates);
        return candidates;
      })
      .map((request) => request.catch(() => [])),
    ...reiPeers
      .map(async (peer) => {
        const rows = await client.run(
          queries.connect.reintersectRoster({
            teamId: circleId,
            peerId: peer.id,
            search: query,
            limit: MENTION_FEDERATION_LIMIT,
          }),
          { type: "complete", ttl: ROSTER_SEARCH_TTL },
        );

        const candidates = rows.flatMap((row): RosterMentionCandidate[] =>
          row.displayName
            ? [
                {
                  actorId: null,
                  item: {
                    id: rosterMentionId({
                      provider: "reintersect",
                      peerId: peer.id,
                      externalUserId: row.id,
                    }),
                    type: "person",
                    text: row.displayName,
                    imageUrl: null,
                    subtitle: peer.displayName,
                  },
                },
              ]
            : [],
        );

        await publish(peer.id, candidates);
        return candidates;
      })
      .map((request) => request.catch(() => [])),
  ]);

  return signal?.aborted ? [] : peerResults.flat();
};
