import type {
  SlackImportChannelRow,
  SlackImportExportPartRow,
  SlackImportPersonRow,
} from "$lib/components/slackImport/types";
import type {
  SlackGroupFields,
  SlackImportFields,
  SlackWorkspaceSeed,
  WorkspaceChannelSeed,
  WorkspaceGroupSeed,
  WorkspacePersonSeed,
} from "./types";
import { Array } from "effect";
import { storyPerson } from "$lib/components/slackImport/people/peopleStoryFixtures";
import { storyImportRow } from "$lib/components/slackImport/story/slackStoryFixtures";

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

export const slackChannelIdFor = (name: string) =>
  `C${name.replace(/[^a-z0-9]/g, "").toUpperCase()}`;

export const personIdFor = (key: string) => `cperson${key.replace(/[^a-z0-9]/g, "")}`;

export const newImportFields = (id: string, source: "oauth" | "export"): SlackImportFields => {
  const { groups: _groups, channels: _channels, exportParts: _parts, ...fields } = storyImportRow();

  return {
    ...fields,
    id,
    organizationId: STORY_ORG_ID,
    activeOrganizationId: STORY_ORG_ID,
    createdByMemberId: STORY_MEMBER_ID,
    source,
    wizardStep: "connect",
    slackTeamId: null,
    slackTeamName: null,
    slackTeamDomain: null,
    slackEmailDomain: null,
    slackTeamIconUrl: null,
    connectedAt: null,
    circlesConfirmedAt: null,
    peopleConfirmedAt: null,
    snapshotStatus: "idle",
    proposalStatus: "idle",
    channelCount: 0,
    personCount: 0,
    invitedCount: 0,
    customEmojiCount: 0,
    detectedIntegrations: [],
    createdAt: STORY_NOW,
    updatedAt: STORY_NOW,
  };
};

const channelRow = (importId: string, seed: WorkspaceChannelSeed): SlackImportChannelRow => ({
  id: channelIdFor(importId, seed.name),
  importId,
  slackChannelId: slackChannelIdFor(seed.name),
  name: seed.name,
  topic: seed.topic,
  purpose: seed.purpose,
  memberCount: seed.memberCount,
  memberSlackIds: [],
  isArchived: seed.isArchived,
  isPrivate: seed.isPrivate,
  isGeneral: seed.isGeneral,
  slackCreatedAt: STORY_NOW - 400 * DAY_MS,
  activeDaysInWindow: seed.messages > 0 ? Math.min(90, 8 + seed.messages) : 0,
  newestMessageAt: seed.messages > 0 ? STORY_NOW - (seed.name.length % 5) * DAY_MS : null,
  decision: "keep",
  skipReason: null,
  proposedReason: null,
  groupId: null,
  pinnedMessageTs: [],
  messagesImported: 0,
  foldedPostId: null,
  foldSkipReason: null,
  createdAt: STORY_NOW,
  updatedAt: STORY_NOW,
});

export const channelRows = (importId: string, seed: SlackWorkspaceSeed) =>
  Array.map(seed.channels, (channel) => channelRow(importId, channel));

const personRow = (importId: string, seed: WorkspacePersonSeed): SlackImportPersonRow => ({
  ...storyPerson({
    id: personIdFor(seed.key),
    displayName: seed.displayName,
    email: seed.email,
  }),
  importId,
  slackUserId: `U${seed.key.toUpperCase().slice(0, 9)}`,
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
  teamId: seed.isGeneral ? GENERAL_TEAM_ID : null,
  promotionCompletedAt: null,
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
}: ExportPartOptions): SlackImportExportPartRow => ({
  id,
  importId,
  uploadedByMemberId: STORY_MEMBER_ID,
  objectKey: `slack-exports/${STORY_ORG_ID}/${importId}/${id}.zip`,
  fileName,
  sizeBytes,
  status: "reserved",
  failureCode: null,
  slackTeamId: null,
  channelCount: null,
  dayFileCount: null,
  newestMessageAt: null,
  uploadedAt: null,
  inspectedAt: null,
  importedAt: null,
  objectDeletedAt: null,
  createdAt,
  updatedAt: createdAt,
});
