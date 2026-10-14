import type { ConnectChatProvider } from "@reintersect/effect/schema";
import type { MentionSuggestionItem } from "@reintersect/tiptap-svelte";
import type { ChatRosterMember, ChatRosterPeer } from "$lib/components/connect/roster/types";
import { ConnectChatProviderSchema } from "@reintersect/effect/schema";
import { Option, Schema } from "effect";
import { rosterMentionLabel } from "$lib/components/connect/roster/rosterPeers";
import { matchPriority, relevanceTier } from "./mentionRanking";

const RosterMentionIdSchema = Schema.TemplateLiteralParser(
  "roster:",
  ConnectChatProviderSchema,
  ":",
  Schema.NonEmptyString,
  ":",
  Schema.NonEmptyString,
);

export interface RosterMentionTarget {
  readonly peerId: string;
  readonly externalUserId: string;
}

export interface RosterMention extends RosterMentionTarget {
  readonly provider: ConnectChatProvider;
}

export interface RosterMentionCandidate {
  readonly item: MentionSuggestionItem;
  readonly actorId: string | null;
}

interface RosterMentionCandidatesOptions {
  readonly peer: ChatRosterPeer;
  readonly rows: ReadonlyArray<ChatRosterMember>;
}

export const rosterMentionId = ({ provider, peerId, externalUserId }: RosterMention) =>
  `roster:${provider}:${peerId}:${externalUserId}`;

export const parseRosterMentionId = (id: string) =>
  Schema.decodeUnknownOption(RosterMentionIdSchema)(id).pipe(
    Option.map(
      ([, provider, , peerId, , externalUserId]): RosterMention => ({
        provider,
        peerId,
        externalUserId,
      }),
    ),
  );

export const isRosterMention = (item: MentionSuggestionItem) =>
  item.type === "person" && Option.isSome(parseRosterMentionId(item.id));

export const rosterMentionCandidates = ({ peer, rows }: RosterMentionCandidatesOptions) => {
  const subtitle = rosterMentionLabel(peer);

  return rows.map(
    (row): RosterMentionCandidate => ({
      actorId: row.actorId,
      item: {
        id: rosterMentionId({
          provider: peer.provider,
          peerId: peer.id,
          externalUserId: row.externalUserId,
        }),
        type: "person",
        text: row.displayName,
        imageUrl: row.avatarUrl,
        subtitle,
      },
    }),
  );
};

interface MergeRosterMentionsOptions {
  readonly items: ReadonlyArray<MentionSuggestionItem>;
  readonly candidates: ReadonlyArray<RosterMentionCandidate>;
  readonly query: string;
}

export const mergeRosterMentions = ({ items, candidates, query }: MergeRosterMentionsOptions) => {
  const listedPeople = new Set(items.filter(({ type }) => type === "person").map(({ id }) => id));
  const unlisted = candidates
    .filter(({ actorId }) => actorId === null || !listedPeople.has(actorId))
    .map(({ item }) => item);

  return unlisted
    .toSorted((a, b) => matchPriority(a, query) - matchPriority(b, query))
    .reduce(
      (merged, item) => {
        const tier = relevanceTier(item, query);
        const position = merged.findIndex((existing) => {
          const existingTier = relevanceTier(existing, query);

          return existingTier > tier || (existingTier === tier && existing.type !== "person");
        });

        return merged.toSpliced(position === -1 ? merged.length : position, 0, item);
      },
      [...items],
    );
};
