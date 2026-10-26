import type { ConnectPeerKind } from "@reintersect/effect/schema";
import type { MentionSuggestionItem } from "@reintersect/tiptap-svelte";
import type {
  ChatRosterPeer,
  ChatUserGroup,
  MentionRosterMember,
} from "$lib/components/connect/roster/types";
import { m } from "@reintersect/copy/messages";
import { ConnectPeerKindSchema } from "@reintersect/effect/schema";
import { Option, Schema } from "effect";
import { rosterMentionLabel } from "$lib/components/connect/roster/rosterPeers";
import { matchPriority, relevanceTier } from "./mentionRanking";

const RosterMentionIdSchema = Schema.TemplateLiteralParser(
  "roster:",
  ConnectPeerKindSchema,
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
  readonly provider: ConnectPeerKind;
}

export interface RosterMentionCandidate {
  readonly item: MentionSuggestionItem;
  readonly actorId: string | null;
}

interface RosterMentionCandidatesOptions {
  readonly peer: ChatRosterPeer;
  readonly rows: ReadonlyArray<MentionRosterMember>;
}

interface UserGroupMentionCandidatesOptions {
  readonly peer: ChatRosterPeer;
  readonly groups: ReadonlyArray<ChatUserGroup>;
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
  const place = rosterMentionLabel(peer);
  const appPlace = m.connect_roster_mention_app({ place });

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
        subtitle: row.isBot ? appPlace : place,
      },
    }),
  );
};

export const userGroupMentionCandidates = ({ peer, groups }: UserGroupMentionCandidatesOptions) =>
  groups.map(
    (group): RosterMentionCandidate => ({
      actorId: group.actorId,
      item: {
        id: rosterMentionId({
          provider: peer.provider,
          peerId: peer.id,
          externalUserId: group.externalGroupId,
        }),
        type: "person",
        text: group.handle,
        imageUrl: null,
        subtitle: m.connect_roster_mention_group_slack({ name: group.displayName }),
      },
    }),
  );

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
