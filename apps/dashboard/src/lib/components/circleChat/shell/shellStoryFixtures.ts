import type { CircleChatView, CircleTopbarMember } from "./types";
import { readStateFixture, teamHeadFixture } from "$lib/story/turnStateFixtures";
import { circleChatViewPath, circleChatViewRouteId } from "./circleViews";

export type ShellStoryState = "loading" | "error" | "empty" | "populated";

export const STORY_SESSION = {
  memberId: "member-story",
  orgId: "organization-story",
  userId: "user-story",
};

export const STORY_CIRCLE_SLUG = "product";

const STORY_READ_ENTRY = "01JA0000000000000000000001";

const STORY_UNREAD_ENTRY = "01JA0000000000000000000002";

interface StoryCircleOptions {
  readonly slug: string;
  readonly name: string;
  readonly emoji: string;
  readonly kind?: "chat" | "posts";
  readonly ambient?: boolean;
}

export const storyTeam = ({
  slug,
  name,
  emoji,
  kind = "chat",
  ambient = false,
}: StoryCircleOptions) => ({
  id: `team-${slug}`,
  createdAt: 1,
  slug,
  name,
  emoji,
  description: null,
  image: null,
  imageTransformedAt: null,
  visibility: "public" as const,
  joinPolicy: "open" as const,
  external: false,
  agentLevel: null,
  orgId: STORY_SESSION.orgId,
  ...teamHeadFixture({
    id: `team-${slug}`,
    latestStreamEntryId: ambient ? STORY_UNREAD_ENTRY : STORY_READ_ENTRY,
    postCount: 1,
    eventCount: 1,
    createdAt: 1,
  }),
  kind,
  messageBoardActivity: ambient
    ? {
        id: `activity-team-${slug}`,
        teamId: `team-${slug}`,
        postId: `post-team-${slug}`,
        replyId: null,
        actorId: "member-other",
        createdAt: 1,
      }
    : undefined,
});

const PEOPLE = [
  ["ava", "Ava", "Okafor"],
  ["noah", "Noah", "Brennan"],
  ["priya", "Priya", "Shah"],
  ["mateo", "Mateo", "Lopez"],
  ["june", "June", "Park"],
] as const;

export const STORY_TEAM_MEMBERS = PEOPLE.map(([key, firstName, lastName]) => ({
  id: `team-member-${key}`,
  memberId: `member-${key}`,
  member: {
    id: `member-${key}`,
    user: { id: `user-${key}`, name: `${firstName} ${lastName}`, firstName, lastName, image: null },
  },
}));

export const STORY_TOPBAR_MEMBERS: ReadonlyArray<CircleTopbarMember> = STORY_TEAM_MEMBERS.map(
  ({ id, memberId, member }) => ({ id, memberId, user: member.user }),
);

export const storyMember = (slug: string) => ({
  id: `team-member-me-${slug}`,
  teamId: `team-${slug}`,
  memberId: STORY_SESSION.memberId,
  role: "admin" as const,
  disabled: false,
  createdAt: 1,
  joinedAt: 1,
  notificationMode: "relevant" as const,
  notificationsMutedAt: null,
  notificationsMutedUntil: null,
  ...readStateFixture({ id: `team-member-me-${slug}`, chatReadEntryId: STORY_READ_ENTRY }),
  chatNotificationMode: "conversations" as const,
});

export const storyNeedsMeRows = (teamId: string, count: number) =>
  Array.from({ length: count }, (_, index) => ({
    id: `card-${teamId}-${index}`,
    teamId,
    phase: "waiting" as const,
  }));

export const storyThisWeekRows = (teamId: string, count: number) => {
  const now = Date.now();

  return Array.from({ length: count }, (_, index) => ({
    id: `card-${teamId}-week-${index}`,
    teamId,
    phase: "discussing" as const,
    lastMessageAt: now,
  }));
};

export const storyPage = (view: CircleChatView, slug = STORY_CIRCLE_SLUG) => ({
  sveltekit_experimental: {
    state: {
      page: {
        url: new URL(`https://app.reintersect.com${circleChatViewPath({ teamSlug: slug, view })}`),
        params: { slug },
        route: { id: circleChatViewRouteId(view) },
      },
    },
  },
});

const TOPBAR_ACTIONS = [
  ["bookmarks", "[data-circle-bookmarks-button]"],
  ["members", "[data-circle-topbar-members]"],
  ["about", "[data-circle-about-toggle]"],
] as const;

export const topbarActionOrder = (root: ParentNode) =>
  Array.from(root.querySelectorAll(TOPBAR_ACTIONS.map(([, selector]) => selector).join(", "))).map(
    (element) => TOPBAR_ACTIONS.find(([, selector]) => element.matches(selector))?.[0],
  );
