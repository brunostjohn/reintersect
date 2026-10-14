import type {
  ChatImportChannelRow,
  ChatImportExportPartRow,
  ChatImportPersonRow,
} from "$lib/components/chatImport/types";
import type {
  ChatImportFields,
  SlackGroupFields,
  SlackWorkspaceSeed,
  WorkspaceChannelSeed,
  WorkspaceGroupSeed,
  WorkspacePersonSeed,
} from "./types";
import { Array, identity, Option } from "effect";
import { storyPerson } from "$lib/components/chatImport/people/peopleStoryFixtures";
import { storyImportRow } from "$lib/components/chatImport/story/slackStoryFixtures";

export const STORY_ORG_ID = "corgacme000000000000001";
export const STORY_MEMBER_ID = "cmembermaya0000000000001";
export const STORY_USER_ID = "cusermaya000000000000001";
export const GENERAL_TEAM_ID = "cteamgeneral0000000000001";
export const DAY_MS = 86_400_000;
export const STORY_NOW = Date.UTC(2026, 8, 20, 9, 30);

const SEQUENCE = { next: 0 };

export class IdSource {
  make = (prefix: string) => {
    SEQUENCE.next += 1;

    return `c${prefix}${SEQUENCE.next.toString(36).padStart(20 - prefix.length, "0")}`;
  };
}

export const channelIdFor = (importId: string, name: string) =>
  `ch${importId.slice(-6)}${name.replace(/[^a-z0-9]/g, "").slice(0, 16)}`;

export const sourceChannelIdFor = (name: string) =>
  `C${name.replace(/[^a-z0-9]/g, "").toUpperCase()}`;

export const personIdFor = (key: string) => `cperson${key.replace(/[^a-z0-9]/g, "")}`;

export const newImportFields = (id: string, source: "oauth" | "export"): ChatImportFields => {
  const {
    groups: _groups,
    channels: _channels,
    exportParts: _parts,
    sharedTeams: _teams,
    ...fields
  } = storyImportRow();

  return {
    ...fields,
    id,
    organizationId: STORY_ORG_ID,
    activeOrganizationId: STORY_ORG_ID,
    createdByMemberId: STORY_MEMBER_ID,
    source,
    wizardStep: "connect",
    sourceWorkspaceId: null,
    sourceWorkspaceName: null,
    sourceWorkspaceDomain: null,
    sourceEmailDomain: null,
    sourceWorkspaceIconUrl: null,
    connectedAt: null,
    slackBotConnected: false,
    circlesConfirmedAt: null,
    peopleConfirmedAt: null,
    snapshotStatus: "idle",
    proposalStatus: "idle",
    circlesStatus: "idle",
    probeStatus: "idle",
    circlesConfirmedByMemberId: null,
    channelCount: 0,
    personCount: 0,
    invitedCount: 0,
    customEmojiCount: 0,
    detectedIntegrations: [],
    createdAt: STORY_NOW,
    updatedAt: STORY_NOW,
  };
};

export const sourceUserIdFor = (key: string) => `U${key.toUpperCase()}`;

type LateEvidence = "inactive" | "feed" | "none";

interface ChannelRowOptions {
  readonly importId: string;
  readonly seed: WorkspaceChannelSeed;
  readonly position: number;
  readonly circle: number;
  readonly humans: ReadonlyArray<string>;
}

const COVERED_DAYS = 120;

const FEED_SAMPLE = { sampledMessageCount: 40, botMessageCount: 39, humanAuthorCount: 1 };

const NO_SAMPLE = { sampledMessageCount: null, botMessageCount: null, humanAuthorCount: null };

const FEED_APPS: ReadonlyArray<readonly [RegExp, string]> = [
  [/github/, "GitHub"],
  [/linear/, "Linear"],
  [/sentry/, "Sentry"],
  [/alert/, "PagerDuty"],
];

const feedApps = (name: string) =>
  Array.filterMap(FEED_APPS, ([pattern, app]) =>
    pattern.test(name) ? Option.some(app) : Option.none(),
  );

const lateEvidence = (seed: WorkspaceChannelSeed, position: number): LateEvidence => {
  if (seed.group === null || seed.isGeneral) return "none";
  if (position % 17 === 16) return "inactive";

  return position % 29 === 20 ? "feed" : "none";
};

const memberIds = ({ seed, circle, humans }: ChannelRowOptions) =>
  Array.filterMap(Array.makeBy(Math.min(seed.memberCount, humans.length), identity), (index) =>
    Array.get(humans, (circle * 3 + index) % humans.length),
  );

const channelRow = (options: ChannelRowOptions): ChatImportChannelRow => {
  const { importId, seed, position } = options;
  const late = lateEvidence(seed, position);
  const feed = late === "feed" || seed.skipReason === "botFeed";
  const active = seed.messages > 0 && late !== "inactive";
  const apps = feed ? feedApps(seed.name) : [];

  return {
    id: channelIdFor(importId, seed.name),
    importId,
    sourceChannelId: sourceChannelIdFor(seed.name),
    kind: "text",
    name: seed.name,
    topic: seed.topic,
    purpose: seed.purpose,
    memberCount: seed.memberCount,
    memberSourceIds: memberIds(options),
    membersUnknown: false,
    isArchived: seed.isArchived,
    isPrivate: seed.isPrivate,
    isGeneral: seed.isGeneral,
    sourceCreatedAt: STORY_NOW - 400 * DAY_MS,
    categoryName: null,
    sourceParentId: null,
    postCount: null,
    historyCrawledAt: null,
    activeDaysInWindow: null,
    newestMessageAt: active ? STORY_NOW - (seed.name.length % 5) * DAY_MS : null,
    recentMessageCount: active ? seed.messages : 0,
    activityCoveredSince: STORY_NOW - COVERED_DAYS * DAY_MS,
    activityProbeQueuedAt: null,
    activityProbedAt: null,
    ...(feed ? FEED_SAMPLE : NO_SAMPLE),
    botNames: feed && apps.length === 0 ? ["Linear"] : apps,
    needsReview: late === "none" && seed.group !== null && !seed.isGeneral && position % 11 === 9,
    decision: "keep",
    skipReason: null,
    proposedReason: null,
    groupId: null,
    pinnedMessageIds: [],
    messagesImported: 0,
    foldedPostId: null,
    foldSkipReason: null,
    sharedWithTeamIds: [...seed.sharedWith],
    reconnectAfterImport: seed.sharedWith.length > 0,
    connectInvitePostedAt: null,
    proposedKind: null,
    kindSource: null,
    kindEvidence: null,
    createdAt: STORY_NOW,
    updatedAt: STORY_NOW,
  };
};

export const channelRows = (importId: string, seed: SlackWorkspaceSeed) => {
  const humans = Array.filterMap(seed.people, ({ key, isBot }) =>
    isBot ? Option.none() : Option.some(sourceUserIdFor(key)),
  );
  const circleOf = (group: string | null) =>
    Option.getOrElse(
      Array.findFirstIndex(seed.groups, ({ key }) => key === group),
      () => 0,
    );

  return Array.map(seed.channels, (channel, position) =>
    channelRow({ importId, seed: channel, position, circle: circleOf(channel.group), humans }),
  );
};

const personRow = (importId: string, seed: WorkspacePersonSeed): ChatImportPersonRow => ({
  ...storyPerson({
    id: personIdFor(seed.key),
    displayName: seed.displayName,
    email: seed.email,
  }),
  importId,
  sourceUserId: sourceUserIdFor(seed.key),
  realName: seed.realName,
  title: seed.title,
  isAdmin: seed.isAdmin,
  isGuest: seed.isGuest,
  isBot: seed.isBot,
  tz: seed.tz,
  matchedMemberId: seed.matchedMember ? `cmember${seed.key}` : null,
  matchedUserId: seed.matchedMember || seed.matchedUser ? `cuser${seed.key}` : null,
  inviteDecision: seed.matchedMember ? "existing" : "invite",
  inviteStatus: seed.matchedMember ? "alreadyMember" : "notInvited",
});

export const personRows = (importId: string, seed: SlackWorkspaceSeed) =>
  Array.map(seed.people, (person) => personRow(importId, person));

export const sharedTeamRows = (importId: string, seed: SlackWorkspaceSeed) =>
  Array.map(seed.sharedTeams, ({ teamId, name, iconUrl }) => ({
    importId,
    sourceWorkspaceId: teamId,
    name,
    iconUrl,
    createdAt: STORY_NOW,
  }));

interface GroupRowOptions {
  readonly id: string;
  readonly importId: string;
  readonly seed: WorkspaceGroupSeed;
  readonly position: number;
}

export const groupRow = ({ id, importId, seed, position }: GroupRowOptions): SlackGroupFields => ({
  id,
  importId,
  name: seed.name,
  emoji: seed.emoji,
  isGeneral: seed.isGeneral,
  proposedReason: seed.reason,
  position,
  confirmed: false,
  createSlug: null,
  createVisibility: null,
  widenedChannelIds: [],
  teamId: seed.isGeneral ? GENERAL_TEAM_ID : null,
  promotionCompletedAt: null,
  kind: null,
  matchSource: null,
  matchFacts: null,
  team: undefined,
  createdAt: STORY_NOW,
  updatedAt: STORY_NOW,
});

interface ExportPartOptions {
  readonly id: string;
  readonly importId: string;
  readonly fileName: string;
  readonly sizeBytes: number;
  readonly createdAt: number;
}

export const exportPartRow = ({
  id,
  importId,
  fileName,
  sizeBytes,
  createdAt,
}: ExportPartOptions): ChatImportExportPartRow => ({
  id,
  importId,
  uploadedByMemberId: STORY_MEMBER_ID,
  objectKey: `slack-exports/${STORY_ORG_ID}/${importId}/${id}.zip`,
  fileName,
  sizeBytes,
  status: "reserved",
  failureCode: null,
  sourceWorkspaceId: null,
  channelCount: null,
  dayFileCount: null,
  newestMessageAt: null,
  channelCursor: null,
  uploadedAt: null,
  inspectedAt: null,
  importedAt: null,
  objectDeletedAt: null,
  createdAt,
  updatedAt: createdAt,
});
