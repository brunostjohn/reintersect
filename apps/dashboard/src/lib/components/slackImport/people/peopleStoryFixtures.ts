import type { SlackImportPersonRow } from "$lib/components/slackImport/types";
import { Array } from "effect";

const CREATED_AT = Date.UTC(2026, 8, 24);

interface StoryPersonOptions extends Partial<Omit<SlackImportPersonRow, "contact">> {
  readonly id: string;
  readonly displayName: string;
  readonly email?: string | null;
}

export const storyPerson = ({ email, ...overrides }: StoryPersonOptions) =>
  ({
    importId: "import-story",
    slackUserId: `U${overrides.id.toUpperCase()}`,
    slackTeamId: null,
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
  }) satisfies SlackImportPersonRow;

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
