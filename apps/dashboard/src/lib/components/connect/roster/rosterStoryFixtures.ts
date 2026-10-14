import type { ConnectChatProvider, ConnectPeerStatus } from "@reintersect/effect/schema";
import type { StoryZeroView } from "$lib/components/agents/storyZero";
import type { ChatRosterMember } from "./types.ts";
import { Schema } from "effect";
import { COMPLETE, ERRORED, UNKNOWN } from "$lib/components/agents/storyZero";

export const STORY_TEAM_ID = "team-story-roster";

export const STORY_SYNCED_AT = Date.UTC(2026, 9, 1, 9, 30);

export const STORY_FROZEN_AT = Date.UTC(2026, 8, 22, 16);

const FIRST_NAMES = [
  "Ada",
  "Grace",
  "Linus",
  "Margaret",
  "Alan",
  "Katherine",
  "Dennis",
  "Barbara",
  "Ken",
  "Frances",
  "Edsger",
  "Radia",
  "Tim",
  "Hedy",
  "John",
  "Sophie",
  "Donald",
  "Jean",
  "Guido",
  "Annie",
];

const LAST_NAMES = [
  "Lovelace",
  "Hopper",
  "Torvalds",
  "Hamilton",
  "Turing",
  "Johnson",
  "Ritchie",
  "Liskov",
  "Thompson",
  "Allen",
  "Dijkstra",
  "Perlman",
  "Berners-Lee",
  "Lamarr",
  "McCarthy",
  "Wilson",
  "Knuth",
  "Bartik",
  "van Rossum",
  "Easley",
];

const AVATAR_EVERY = 3;

export const storyRosterMembers = (count: number): ReadonlyArray<ChatRosterMember> =>
  Array.from({ length: count }, (_, index) => {
    const first = FIRST_NAMES[index % FIRST_NAMES.length] ?? "Ada";
    const last = LAST_NAMES[Math.floor(index / FIRST_NAMES.length) % LAST_NAMES.length] ?? "";
    const round = Math.floor(index / (FIRST_NAMES.length * LAST_NAMES.length));

    return {
      id: `roster-member-${index}`,
      externalUserId: `U${String(index).padStart(6, "0")}`,
      displayName: round === 0 ? `${first} ${last}` : `${first} ${last} ${round + 1}`,
      avatarUrl:
        index % AVATAR_EVERY === 0 ? `https://picsum.photos/seed/roster-${index}/96/96` : null,
      actorId: null,
    };
  }).toSorted((a, b) => a.displayName.localeCompare(b.displayName));

export const STORY_LONG_NAME_MEMBERS: ReadonlyArray<ChatRosterMember> = [
  {
    id: "roster-long-1",
    externalUserId: "U-long-1",
    displayName:
      "Maximiliana Wolfeschlegelsteinhausenbergerdorff of the Northern Partnerships Team",
    avatarUrl: null,
    actorId: null,
  },
  {
    id: "roster-long-2",
    externalUserId: "U-long-2",
    displayName: "Bartholomew Featherstonehaugh-Cholmondeley (he/him) · Platform reliability",
    avatarUrl: null,
    actorId: null,
  },
  {
    id: "roster-long-3",
    externalUserId: "U-long-3",
    displayName: "李小龍",
    avatarUrl: null,
    actorId: null,
  },
];

export interface StoryChatPeerOptions {
  readonly id: string;
  readonly provider: ConnectChatProvider;
  readonly displayName: string;
  readonly channelName: string;
  readonly rosterCount: number;
  readonly status?: ConnectPeerStatus;
  readonly syncedAt?: number | null;
  readonly frozenAt?: number | null;
}

export const storyChatPeer = ({
  id,
  provider,
  displayName,
  channelName,
  rosterCount,
  status = "active",
  syncedAt = STORY_SYNCED_AT,
  frozenAt = null,
}: StoryChatPeerOptions) => ({
  id,
  kind: provider,
  role: "peer" as const,
  status,
  statusReason: null,
  displayName,
  avatarUrl: null,
  organizationId: null,
  chatChannelName: channelName,
  rosterCount,
  rosterSyncedAt: syncedAt,
  rosterFrozenAt: frozenAt,
  disconnectedAt: frozenAt,
  updatedAt: STORY_SYNCED_AT,
});

type StoryPeer = ReturnType<typeof storyChatPeer>;

const STORY_OWN_PEER = {
  id: "peer-story-host",
  kind: "reintersect" as const,
  role: "host" as const,
  status: "active" as const,
  statusReason: null,
  displayName: "Reintersect",
  avatarUrl: null,
  organizationId: "organization-story",
  chatChannelName: null,
  rosterCount: 0,
  rosterSyncedAt: null,
  rosterFrozenAt: null,
  disconnectedAt: null,
  updatedAt: STORY_SYNCED_AT,
};

export const storyOwnPeer = (peers: ReadonlyArray<StoryPeer>) => ({
  ...STORY_OWN_PEER,
  teamId: STORY_TEAM_ID,
  connection: { peers: [STORY_OWN_PEER, ...peers] },
});

export type StoryRosterRows = "loading" | "error" | ReadonlyArray<ChatRosterMember>;

const StoryRosterPageArgs = Schema.Struct({
  search: Schema.optional(Schema.String),
  limit: Schema.Number,
  dir: Schema.Literal("forward", "backward"),
  start: Schema.NullOr(Schema.Struct({ id: Schema.String })),
});

const StoryRosterMemberArgs = Schema.Struct({
  search: Schema.optional(Schema.String),
  id: Schema.String,
});

export const storyRosterList = (rows: StoryRosterRows) => {
  const views = new Map<string, StoryZeroView>();

  const remember = (key: string, build: () => StoryZeroView) => {
    const cached = views.get(key);

    if (cached !== undefined) return cached;

    const view = build();
    views.set(key, view);

    return view;
  };

  const settled = (build: (members: ReadonlyArray<ChatRosterMember>) => unknown) => {
    if (rows === "loading") return { current: undefined, details: UNKNOWN };
    if (rows === "error") return { current: undefined, details: ERRORED };

    return { current: build(rows), details: COMPLETE };
  };

  const matching = (members: ReadonlyArray<ChatRosterMember>, search: string | undefined) => {
    const term = search?.toLocaleLowerCase();

    if (term === undefined) return members;

    return members.filter(({ displayName }) => displayName.toLocaleLowerCase().includes(term));
  };

  const page = (args: unknown) =>
    remember(`page:${JSON.stringify(args)}`, () => {
      const { search, limit, dir, start } = Schema.decodeUnknownSync(StoryRosterPageArgs)(args);

      return settled((members) => {
        const visible = matching(members, search);
        const at = start === null ? -1 : visible.findIndex(({ id }) => id === start.id);

        if (dir === "forward") return visible.slice(at + 1, at + 1 + limit);

        const end = start === null ? visible.length : Math.max(at, 0);

        return visible.slice(Math.max(0, end - limit), end).toReversed();
      });
    });

  const single = (args: unknown) =>
    remember(`single:${JSON.stringify(args)}`, () => {
      const { search, id } = Schema.decodeUnknownSync(StoryRosterMemberArgs)(args);

      return settled((members) => matching(members, search).find((member) => member.id === id));
    });

  return { page, single };
};
