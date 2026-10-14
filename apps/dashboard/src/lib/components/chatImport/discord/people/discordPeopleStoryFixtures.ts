import type { ChatImportChannelRow, ChatImportPersonRow } from "$lib/components/chatImport/types";
import type { ConfirmDiscordPeopleResult, PickableMember } from "./types";
import { Array } from "effect";
import {
  storyMember,
  storyPerson,
  suggesting,
} from "$lib/components/chatImport/people/peopleStoryFixtures";
import { storyImportRow } from "$lib/components/chatImport/story/slackStoryFixtures";

const SERVER_ICON =
  "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 36 36'><rect width='36' height='36' rx='8' fill='%2327272a'/><text x='18' y='24' font-family='sans-serif' font-size='16' font-weight='700' text-anchor='middle' fill='white'>H</text></svg>";

export const STORY_JOIN_TOKEN = "q3Zt8XkM2vRb7NwLpYc5Hd9GfJs4Ae1u";

const STORY_JOIN_URL = `https://app.reintersect.com/auth/join/${STORY_JOIN_TOKEN}`;

interface DiscordPersonOptions extends Partial<Omit<ChatImportPersonRow, "contact">> {
  readonly id: string;
  readonly displayName: string;
  readonly email?: string | null;
}

export const discordPerson = ({ email = null, ...overrides }: DiscordPersonOptions) =>
  storyPerson({
    sourceUserId: `d-${overrides.id}`,
    username: overrides.displayName.toLowerCase().replaceAll(" ", "."),
    inviteDecision: "skip",
    email,
    ...overrides,
  });

interface DiscordChannelOptions {
  readonly id: string;
  readonly name: string;
  readonly memberSourceIds: readonly string[];
  readonly isPrivate?: boolean;
}

export const discordChannel = ({
  id,
  name,
  memberSourceIds,
  isPrivate = false,
}: DiscordChannelOptions): ChatImportChannelRow => ({
  id,
  importId: "import-story",
  sourceChannelId: `c-${id}`,
  kind: "text",
  name,
  topic: "",
  purpose: "",
  memberCount: memberSourceIds.length,
  memberSourceIds: [...memberSourceIds],
  membersUnknown: false,
  isArchived: false,
  isPrivate,
  isGeneral: id === "general",
  sourceCreatedAt: null,
  categoryName: "Text channels",
  sourceParentId: "category-text",
  postCount: null,
  historyCrawledAt: null,
  activeDaysInWindow: 30,
  newestMessageAt: null,
  recentMessageCount: 100,
  activityCoveredSince: null,
  activityProbeQueuedAt: null,
  activityProbedAt: null,
  sampledMessageCount: 100,
  botMessageCount: 0,
  humanAuthorCount: memberSourceIds.length,
  botNames: [],
  needsReview: false,
  decision: "keep",
  skipReason: null,
  proposedReason: null,
  groupId: null,
  pinnedMessageIds: [],
  messagesImported: 0,
  foldedPostId: null,
  foldSkipReason: null,
  sharedWithTeamIds: [],
  reconnectAfterImport: false,
  connectInvitePostedAt: null,
  proposedKind: null,
  kindSource: null,
  kindEvidence: null,
  createdAt: 0,
  updatedAt: 0,
});

export const STORY_DISCORD_PEOPLE = [
  discordPerson({ id: "ada", displayName: "Ada Lovelace", matchedMemberId: "m-ada" }),
  discordPerson({ id: "alan", displayName: "Alan Turing" }),
  discordPerson({ id: "grace", displayName: "Grace Hopper", email: "grace@hopper.dev" }),
  discordPerson({ id: "katherine", displayName: "Katherine Johnson" }),
  discordPerson({ id: "linus", displayName: "Linus Park", username: "linuxlinus" }),
  discordPerson({ id: "margaret", displayName: "Margaret Hamilton" }),
  discordPerson({ id: "radia", displayName: "Radia Perlman" }),
  discordPerson({ id: "barbara", displayName: "Barbara Liskov" }),
  discordPerson({ id: "frances", displayName: "Frances Allen" }),
  discordPerson({ id: "hedy", displayName: "Hedy Lamarr" }),
  discordPerson({ id: "jean", displayName: "Jean Bartik" }),
];

const suggestedMember = (id: string, name: string) =>
  suggesting(storyMember({ id: `m-${id}`, name, email: `${id}@hopperlabs.dev` }));

export const STORY_DISCORD_SUGGESTED = [
  discordPerson({ id: "ada", displayName: "Ada Lovelace", matchedMemberId: "m-ada" }),
  discordPerson({
    id: "alan",
    displayName: "Alan Turing",
    ...suggestedMember("alan", "Alan Turing"),
  }),
  discordPerson({
    id: "grace",
    displayName: "Grace Hopper",
    email: "grace@hopper.dev",
    ...suggestedMember("grace", "Grace Brewster Hopper"),
  }),
  discordPerson({ id: "katherine", displayName: "Katherine Johnson" }),
  discordPerson({
    id: "linus",
    displayName: "[TTV] linus ✦",
    username: "linuxlinus",
    ...suggestedMember("linus", "Linus Park"),
  }),
  discordPerson({
    id: "margaret",
    displayName: "m4rg4ret",
    username: "mham_1936",
    ...suggestedMember("margaret", "Margaret Hamilton"),
  }),
  discordPerson({ id: "radia", displayName: "Radia Perlman" }),
  discordPerson({
    id: "barbara",
    displayName: "Barbara Liskov",
    ...suggestedMember("barbara", "Barbara Liskov"),
  }),
  discordPerson({ id: "frances", displayName: "Frances Allen" }),
  discordPerson({ id: "hedy", displayName: "Hedy Lamarr" }),
  discordPerson({ id: "jean", displayName: "Jean Bartik" }),
];

const RECENT_POSTERS = ["d-ada", "d-alan", "d-grace", "d-katherine", "d-linus", "d-margaret"];

export const STORY_DISCORD_CHANNELS = [
  discordChannel({ id: "general", name: "general", memberSourceIds: RECENT_POSTERS }),
  discordChannel({ id: "design", name: "design", memberSourceIds: ["d-grace", "d-radia"] }),
  discordChannel({
    id: "mods",
    name: "mods",
    memberSourceIds: ["d-ada", "d-barbara", "d-frances"],
    isPrivate: true,
  }),
];

export const STORY_DISCORD_SOLO = [
  discordPerson({ id: "ada", displayName: "Ada Lovelace", matchedMemberId: "m-ada" }),
];

export const STORY_DISCORD_REVIEWED = [
  discordPerson({
    id: "ada",
    displayName: "Ada Lovelace",
    matchedMemberId: "m-ada",
    inviteDecision: "existing",
    inviteStatus: "alreadyMember",
  }),
  discordPerson({ id: "alan", displayName: "Alan Turing", inviteDecision: "invite" }),
  discordPerson({
    id: "grace",
    displayName: "Grace Hopper",
    email: "grace@hopper.dev",
    inviteDecision: "invite",
    inviteStatus: "invited",
  }),
  discordPerson({
    id: "katherine",
    displayName: "Katherine Johnson",
    email: "katherine@nasa",
    inviteDecision: "invite",
    inviteStatus: "failed",
  }),
  discordPerson({ id: "linus", displayName: "Linus Park", inviteDecision: "invite" }),
  discordPerson({ id: "margaret", displayName: "Margaret Hamilton", inviteDecision: "invite" }),
  discordPerson({ id: "barbara", displayName: "Barbara Liskov" }),
  discordPerson({ id: "frances", displayName: "Frances Allen" }),
];

const workspaceMember = (id: string, name: string): PickableMember => ({
  id: `m-${id}`,
  user: { name, email: `${id}@hopperlabs.dev`, image: null },
});

export const STORY_WORKSPACE_MEMBERS = [
  workspaceMember("ada", "Ada Lovelace"),
  workspaceMember("alan", "Alan Turing"),
  workspaceMember("grace", "Grace Brewster Hopper"),
  workspaceMember("joan", "Joan Clarke"),
  workspaceMember("margaret", "Margaret Hamilton"),
  workspaceMember("tim", "Tim Berners-Lee"),
];

export const STORY_CONFIRM_FAILED: ConfirmDiscordPeopleResult = {
  allowed: 6,
  invited: 0,
  alreadyMembers: 1,
  failures: [{ personId: "grace", reason: "Failed to create invitation" }],
  joinUrl: STORY_JOIN_URL,
};

export const STORY_CONFIRMED: ConfirmDiscordPeopleResult = {
  allowed: 5,
  invited: 1,
  alreadyMembers: 1,
  failures: [],
  joinUrl: STORY_JOIN_URL,
};

const LARGE_COUNT = 5000;

const LARGE_RECENT = 140;

export const STORY_DISCORD_LARGE = Array.makeBy(LARGE_COUNT, (index) =>
  discordPerson({
    id: `member-${String(index).padStart(4, "0")}`,
    displayName: `Member ${index + 1}`,
    matchedMemberId: index === 0 ? "m-you" : null,
  }),
);

export const STORY_DISCORD_LARGE_CHANNELS = [
  discordChannel({
    id: "general",
    name: "general",
    memberSourceIds: Array.map(
      Array.take(STORY_DISCORD_LARGE, LARGE_RECENT),
      (person) => person.sourceUserId,
    ),
  }),
];

export const storyDiscordRow = (overrides: Parameters<typeof storyImportRow>[0] = {}) =>
  storyImportRow({
    provider: "discord",
    source: "oauth",
    wizardStep: "people",
    sourceWorkspaceName: "Hopper Labs",
    sourceWorkspaceIconUrl: SERVER_ICON,
    sourceEmailDomain: null,
    peopleConfirmedAt: null,
    personCount: STORY_DISCORD_PEOPLE.length,
    channels: STORY_DISCORD_CHANNELS,
    groups: [],
    ...overrides,
  });
