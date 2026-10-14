import type { ChatImportPersonRow } from "$lib/components/chatImport/types";
import { Array } from "effect";

const CREATED_AT = Date.UTC(2026, 8, 24);

interface StoryPersonOptions extends Partial<Omit<ChatImportPersonRow, "contact">> {
  readonly id: string;
  readonly displayName: string;
  readonly email?: string | null;
}

export const storyPerson = ({ email, ...overrides }: StoryPersonOptions) =>
  ({
    importId: "import-story",
    sourceUserId: `U${overrides.id.toUpperCase()}`,
    sourceWorkspaceId: null,
    username: null,
    realName: overrides.displayName,
    title: "",
    avatarUrl: null,
    avatarKey: null,
    isBot: false,
    isDeleted: false,
    isGuest: false,
    isAdmin: false,
    isPlaceholder: false,
    tz: null,
    matchedUserId: null,
    matchedMemberId: null,
    actorId: null,
    inviteDecision: "invite",
    inviteStatus: "notInvited",
    invitationId: null,
    invitedAt: null,
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
    matchedMember: undefined,
    suggestedMemberId: null,
    suggestedMember: undefined,
    ...overrides,
    contact:
      email === null
        ? undefined
        : {
            personId: overrides.id,
            email: email ?? `${overrides.id}@acme.com`,
            createdAt: CREATED_AT,
            updatedAt: CREATED_AT,
          },
  }) satisfies ChatImportPersonRow;

interface StoryMemberOptions {
  readonly id: string;
  readonly name: string;
  readonly email: string;
}

export const storyMember = ({ id, name, email }: StoryMemberOptions) => ({
  id,
  organizationId: "organization-story",
  userId: `user-${id}`,
  role: "member",
  subtitle: null,
  teamId: null,
  slug: null,
  timeZone: null,
  deactivated: false,
  agentInitiationsEnabled: true,
  setupChecklistDismissedAt: null,
  setupChecklistCompletedAt: null,
  setupSkippedItems: [],
  presenceOverride: null,
  presenceOverrideUntil: null,
  customStatusEmoji: null,
  customStatusText: null,
  customStatusUntil: null,
  dndCallsRing: true,
  inCallSince: null,
  sortName: name.toLowerCase(),
  createdAt: CREATED_AT,
  updatedAt: CREATED_AT,
  user: {
    id: `user-${id}`,
    name,
    email,
    emailVerified: true,
    image: null,
    imageTransformedAt: null,
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
    stripeCustomerId: null,
    role: null,
    banned: null,
    banReason: null,
    banExpires: null,
    twoFactorEnabled: null,
    normalizedEmail: email,
    firstName: null,
    lastName: null,
    productsUsed: [],
  },
});

export const suggesting = (member: ReturnType<typeof storyMember>) => ({
  suggestedMemberId: member.id,
  suggestedMember: member,
});

export const STORY_PEOPLE_MIXED = [
  storyPerson({ id: "ada", displayName: "Ada Lovelace", isAdmin: true, matchedMemberId: "m-ada" }),
  storyPerson({ id: "grace", displayName: "Grace Hopper", isAdmin: true }),
  storyPerson({ id: "alan", displayName: "Alan Turing", matchedUserId: "u-alan" }),
  storyPerson({ id: "katherine", displayName: "Katherine Johnson" }),
  storyPerson({ id: "linus", displayName: "Linus", realName: "Linus Park", email: null }),
  storyPerson({ id: "margaret", displayName: "Margaret Hamilton", isGuest: true }),
  storyPerson({ id: "radia", displayName: "Radia Perlman" }),
];

export const STORY_PEOPLE_GUESTS = [
  storyPerson({ id: "ada", displayName: "Ada Lovelace", matchedMemberId: "m-ada" }),
  storyPerson({ id: "barbara", displayName: "Barbara Liskov", isGuest: true }),
  storyPerson({ id: "frances", displayName: "Frances Allen", isGuest: true }),
  storyPerson({ id: "hedy", displayName: "Hedy Lamarr", isGuest: true, email: null }),
  storyPerson({ id: "jean", displayName: "Jean Bartik" }),
];

export const STORY_PEOPLE_SOLO = [
  storyPerson({ id: "ada", displayName: "Ada Lovelace", isAdmin: true, matchedMemberId: "m-ada" }),
];

export const STORY_PEOPLE_MANY = Array.makeBy(600, (index) =>
  storyPerson({
    id: `person-${String(index).padStart(3, "0")}`,
    displayName: `Teammate ${index + 1}`,
    isGuest: index % 17 === 0,
    matchedMemberId: index % 11 === 0 ? `m-${index}` : null,
  }),
);

const LARGE_COUNT = 2000;

const largeId = (index: number) => `teammate-${String(index).padStart(4, "0")}`;

const largeSuggestion = (index: number) =>
  index % 11 !== 0 && index % 23 === 5
    ? suggesting(
        storyMember({
          id: `m-${largeId(index)}`,
          name: `Teammate ${index + 1} Hopper`,
          email: `${largeId(index)}@acme.com`,
        }),
      )
    : {};

export const STORY_PEOPLE_LARGE = Array.makeBy(LARGE_COUNT, (index) =>
  storyPerson({
    id: largeId(index),
    displayName: `Teammate ${index + 1}`,
    isAdmin: index % 97 === 1,
    isGuest: index % 17 === 0,
    matchedMemberId: index % 11 === 0 ? `m-${largeId(index)}` : null,
    ...(index % 41 === 3 ? { email: null } : {}),
    ...largeSuggestion(index),
  }),
);

const largeInviteStatus = (index: number) => {
  if (index % 29 === 2) return "failed";
  if (index % 13 === 0) return "alreadyMember";
  if (index % 4 === 3) return "notInvited";

  return "invited";
};

export const STORY_PEOPLE_LARGE_REVIEWED = Array.makeBy(LARGE_COUNT, (index) =>
  storyPerson({
    id: largeId(index),
    displayName: `Teammate ${index + 1}`,
    isGuest: index % 17 === 0,
    inviteStatus: largeInviteStatus(index),
  }),
);

export const STORY_PEOPLE_REVIEWED = [
  storyPerson({
    id: "ada",
    displayName: "Ada Lovelace",
    isAdmin: true,
    matchedMemberId: "m-ada",
    inviteDecision: "existing",
    inviteStatus: "alreadyMember",
  }),
  storyPerson({ id: "grace", displayName: "Grace Hopper", isAdmin: true, inviteStatus: "invited" }),
  storyPerson({ id: "alan", displayName: "Alan Turing", inviteStatus: "invited" }),
  storyPerson({ id: "katherine", displayName: "Katherine Johnson", inviteStatus: "failed" }),
  storyPerson({ id: "linus", displayName: "Linus", realName: "Linus Park", email: null }),
  storyPerson({
    id: "margaret",
    displayName: "Margaret Hamilton",
    isGuest: true,
    inviteDecision: "skip",
  }),
];

export const STORY_PEOPLE_SUGGESTED = [
  storyPerson({ id: "ada", displayName: "Ada Lovelace", isAdmin: true, matchedMemberId: "m-ada" }),
  storyPerson({
    id: "grace",
    displayName: "Grace Hopper",
    email: "grace.hopper@gmail.com",
    ...suggesting(
      storyMember({ id: "m-grace", name: "Grace Brewster Hopper", email: "grace@acme.com" }),
    ),
  }),
  storyPerson({
    id: "alan",
    displayName: "Alan Turing",
    email: "alan@bletchley.dev",
    ...suggesting(storyMember({ id: "m-alan", name: "Alan Turing", email: "alan@acme.com" })),
  }),
  storyPerson({ id: "katherine", displayName: "Katherine Johnson" }),
  storyPerson({
    id: "linus",
    displayName: "Linus",
    realName: "Linus Park",
    email: null,
    ...suggesting(storyMember({ id: "m-linus", name: "Linus Park", email: "linus@acme.com" })),
  }),
  storyPerson({ id: "margaret", displayName: "Margaret Hamilton", isGuest: true }),
  storyPerson({
    id: "radia",
    displayName: "Radia",
    email: "radia@perlman.net",
    ...suggesting(storyMember({ id: "m-radia", name: "Radia Perlman", email: "radia@acme.com" })),
  }),
];
