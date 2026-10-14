import type { OwnConnectPeer } from "@reintersect/connect-svelte/connectIdentity";
import type { MemberPresence } from "@reintersect/effect/schema";
import { connectIdentity } from "@reintersect/connect-svelte/connectIdentity";
import {
  STORY_SESSION,
  STORY_TEAM_MEMBERS,
  storyMember,
  storyTeam,
} from "$lib/components/circleChat/shell/shellStoryFixtures";
import {
  STORY_BOOKMARK_FOLDER,
  STORY_BOOKMARK_FOLDER_CHILDREN,
  STORY_BOOKMARK_LINKS,
} from "$lib/components/teams/bookmarks/CircleBookmarksPlayground.svelte";

export type CircleAboutStoryState = "loading" | "error" | "empty" | "populated";

export type CircleAboutStoryRole = "admin" | "member" | "peeking";

export type CircleAboutStoryBanner = "none" | "ok" | "broken";

export interface CircleAboutStoryOptions {
  readonly state: CircleAboutStoryState;
  readonly role: CircleAboutStoryRole;
  readonly visibility: "public" | "private";
  readonly banner: CircleAboutStoryBanner;
  readonly longDescription?: boolean;
  readonly crowd?: boolean;
}

export const STORY_ABOUT_SLUG = "launch";

const STORY_BANNERS: Record<CircleAboutStoryBanner, string | null> = {
  none: null,
  ok: "storybook/banners/design-systems.png",
  broken: "storybook/banners/missing.png",
};

const DESCRIPTION =
  "Everything for the October launch: what ships, who owns each piece and where the open questions stand.";

const LONG_DESCRIPTION = [
  DESCRIPTION,
  "Post blockers here first. Anything that needs a decision gets a conversation, and the launch checklist in Bookmarks is the source of truth for dates.",
  "Customer quotes, press notes and the final pricing page copy live in the folders below. Ping Ava for design reviews and Noah for anything touching billing.",
].join("\n\n");

export const STORY_ABOUT_PRESENCE: Readonly<Record<string, MemberPresence>> = {
  "member-ava": "online",
  "member-noah": "idle",
  "member-priya": "dnd",
  "member-june": "online",
  [STORY_SESSION.memberId]: "online",
};

export const storyPresenceOf = (memberId: string) => STORY_ABOUT_PRESENCE[memberId] ?? "offline";

const STORY_SHOWN_MEMBERS = 12;

const STORY_CROWD_SIZE = 140;

const STORY_EXTRA_MEMBERS = Array.from({ length: 14 }, (_, index) => ({
  id: `team-member-extra-${index}`,
  memberId: `member-extra-${index}`,
  member: {
    id: `member-extra-${index}`,
    user: {
      id: `user-extra-${index}`,
      name: `Teammate ${index + 1}`,
      firstName: "Teammate",
      lastName: `${index + 1}`,
      image: null,
    },
  },
}));

export const STORY_ABOUT_BOOKMARKS = [
  ...STORY_BOOKMARK_LINKS,
  STORY_BOOKMARK_FOLDER,
  ...STORY_BOOKMARK_FOLDER_CHILDREN,
];

const storyDescription = (state: CircleAboutStoryState, long: boolean) => {
  if (state === "empty") return null;

  return long ? LONG_DESCRIPTION : DESCRIPTION;
};

const storyAboutOthers = ({ state, longDescription = false }: CircleAboutStoryOptions) => {
  if (state === "empty") return [];

  return [...STORY_TEAM_MEMBERS, ...(longDescription ? STORY_EXTRA_MEMBERS : [])];
};

export const storyAboutCircle = (options: CircleAboutStoryOptions) => {
  const { state, visibility, banner, longDescription = false } = options;

  return {
    ...storyTeam({ slug: STORY_ABOUT_SLUG, name: "Launch", emoji: "🚀" }),
    description: storyDescription(state, longDescription),
    image: STORY_BANNERS[banner],
    visibility,
    teamMembers: storyAboutOthers(options).slice(0, STORY_SHOWN_MEMBERS),
    bookmarks: state === "empty" ? [] : STORY_ABOUT_BOOKMARKS,
  };
};

export const storyAboutMemberCountRows = (options: CircleAboutStoryOptions) => {
  const self = options.role === "peeking" ? [] : [storyMember(STORY_ABOUT_SLUG)];

  return options.crowd === true
    ? Array.from({ length: STORY_CROWD_SIZE }, (_, index) => ({ id: `team-member-row-${index}` }))
    : [...self, ...storyAboutOthers(options)];
};

const STORY_ROLES = {
  admin: { role: "admin" as const, joinedAt: 1 },
  member: { role: "member" as const, joinedAt: 1 },
  peeking: { role: "member" as const, joinedAt: null },
} satisfies Record<CircleAboutStoryRole, { role: string; joinedAt: number | null }>;

export const storyAboutMembership = (role: CircleAboutStoryRole) => ({
  ...storyMember(STORY_ABOUT_SLUG),
  ...STORY_ROLES[role],
});

export const STORY_SELF_MEMBER = {
  id: STORY_SESSION.memberId,
  role: "admin",
  user: {
    id: STORY_SESSION.userId,
    name: "Bruno St John",
    firstName: "Bruno",
    lastName: "St John",
  },
};

const PEER_STATE = { statusReason: null, disconnectedAt: null, updatedAt: 1 };

const OWN_PEER = {
  ...PEER_STATE,
  id: "peer-own",
  kind: "reintersect" as const,
  role: "host" as const,
  status: "active",
  displayName: "Reintersect",
  avatarUrl: null,
  organizationId: STORY_SESSION.orgId,
};

const SLACK_PEER = {
  ...PEER_STATE,
  id: "peer-slack",
  kind: "slack" as const,
  role: "peer" as const,
  status: "active",
  displayName: "Rocicorp",
  avatarUrl: null,
  organizationId: null,
};

export const storyAboutConnection = () =>
  connectIdentity({
    ...OWN_PEER,
    connection: { peers: [OWN_PEER, SLACK_PEER] },
  } satisfies OwnConnectPeer);
