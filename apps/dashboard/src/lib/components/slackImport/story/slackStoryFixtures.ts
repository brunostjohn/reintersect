import type {
  SlackImportChannelRow,
  SlackImportExportPartRow,
  SlackImportGroupRow,
  SlackImportPersonRow,
  SlackImportRow,
} from "$lib/components/slackImport/types";
import { Array } from "effect";

const STORY_IMPORT_ID = "import-story";

export const STORY_SLACK_TEAM_ICON =
  "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 36 36'><rect width='36' height='36' rx='8' fill='%234a154b'/><text x='18' y='24' font-family='sans-serif' font-size='16' font-weight='700' text-anchor='middle' fill='white'>A</text></svg>";

export interface StoryChannelOptions {
  readonly id: string;
  readonly name: string;
  readonly groupId: string | null;
  readonly isPrivate?: boolean;
  readonly isGeneral?: boolean;
  readonly decision?: SlackImportChannelRow["decision"];
  readonly sharedWithTeamIds?: readonly string[];
  readonly reconnectAfterImport?: boolean;
  readonly connectInvitePostedAt?: number | null;
}

export const storyChannel = ({
  id,
  name,
  groupId,
  isPrivate = false,
  isGeneral = false,
  decision = groupId ? "keep" : "skip",
  sharedWithTeamIds = [],
  reconnectAfterImport = false,
  connectInvitePostedAt = null,
}: StoryChannelOptions): SlackImportChannelRow => ({
  id,
  importId: STORY_IMPORT_ID,
  slackChannelId: `C-${id}`,
  name,
  topic: "",
  purpose: "",
  memberCount: 12,
  memberSlackIds: [],
  membersUnknown: false,
  isArchived: false,
  isPrivate,
  isGeneral,
  slackCreatedAt: null,
  activeDaysInWindow: 40,
  newestMessageAt: null,
  recentMessageCount: null,
  activityCoveredSince: null,
  activityProbeQueuedAt: null,
  activityProbedAt: null,
  sampledMessageCount: null,
  botMessageCount: null,
  humanAuthorCount: null,
  botNames: [],
  needsReview: false,
  decision,
  skipReason: groupId ? null : "user",
  proposedReason: null,
  groupId,
  pinnedMessageTs: [],
  messagesImported: 0,
  foldedPostId: null,
  foldSkipReason: null,
  sharedWithTeamIds: [...sharedWithTeamIds],
  reconnectAfterImport,
  connectInvitePostedAt,
  createdAt: 0,
  updatedAt: 0,
});

const STORY_CHANNELS = [
  storyChannel({ id: "general", name: "general", groupId: "group-general", isGeneral: true }),
  storyChannel({ id: "eng", name: "eng", groupId: "group-eng" }),
  storyChannel({ id: "eng-infra", name: "eng-infra", groupId: "group-eng" }),
  storyChannel({ id: "leadership", name: "leadership", groupId: "group-eng", isPrivate: true }),
  storyChannel({ id: "design", name: "design", groupId: "group-design" }),
  storyChannel({ id: "random", name: "random", groupId: null }),
];

export interface StoryGroupOptions {
  readonly id: string;
  readonly name: string;
  readonly position: number;
  readonly channels: readonly SlackImportChannelRow[];
  readonly emoji?: string;
  readonly teamId?: string | null;
}

export const storyGroup = ({
  id,
  name,
  position,
  channels,
  emoji = "💬",
  teamId = `team-${id}`,
}: StoryGroupOptions): SlackImportGroupRow => ({
  id,
  importId: STORY_IMPORT_ID,
  name,
  emoji,
  isGeneral: id === "group-general",
  proposedReason: null,
  position,
  confirmed: true,
  createSlug: id === "group-general" ? null : id.replace(/^group-/, ""),
  createVisibility: id === "group-general" ? null : "public",
  teamId,
  promotionCompletedAt: null,
  createdAt: 0,
  updatedAt: 0,
  channels: Array.filter(channels, (channel) => channel.groupId === id),
});

const STORY_GROUPS = [
  storyGroup({ id: "group-general", name: "General", position: 0, channels: STORY_CHANNELS }),
  storyGroup({ id: "group-eng", name: "Engineering", position: 1, channels: STORY_CHANNELS }),
  storyGroup({ id: "group-design", name: "Design", position: 2, channels: STORY_CHANNELS }),
];

export const storyExportPart = (
  id: string,
  status: SlackImportExportPartRow["status"],
): SlackImportExportPartRow => ({
  id,
  importId: STORY_IMPORT_ID,
  uploadedByMemberId: "member-story",
  objectKey: `slack-exports/${id}.zip`,
  fileName: `Acme Slack export ${id}.zip`,
  sizeBytes: 48_000_000,
  status,
  failureCode: null,
  slackTeamId: "T-story",
  channelCount: null,
  dayFileCount: null,
  newestMessageAt: null,
  channelCursor: null,
  uploadedAt: status === "reserved" ? null : 1,
  inspectedAt: null,
  importedAt: null,
  objectDeletedAt: null,
  createdAt: 0,
  updatedAt: 0,
});

export const storyImportRow = (overrides: Partial<SlackImportRow> = {}): SlackImportRow => ({
  id: STORY_IMPORT_ID,
  organizationId: "organization-story",
  activeOrganizationId: "organization-story",
  createdByMemberId: "member-story",
  source: "oauth",
  status: "active",
  wizardStep: "announce",
  slackTeamId: "T-story",
  slackTeamName: "Acme",
  slackTeamDomain: "acme",
  slackEmailDomain: "acme.com",
  slackTeamIconUrl: STORY_SLACK_TEAM_ICON,
  connectedAt: 1,
  tokenRevokedAt: null,
  windowDays: 90,
  windowStartAt: null,
  windowEndAt: null,
  includeBookmarks: true,
  includePins: true,
  includeEmoji: true,
  includeMemory: true,
  circlesConfirmedAt: 1,
  peopleConfirmedAt: 1,
  announcedAt: null,
  optionsConfirmedAt: null,
  snapshotStatus: "completed",
  proposalStatus: "completed",
  extrasStatus: "idle",
  messagesStatus: "idle",
  filesStatus: "idle",
  memoryStatus: "idle",
  circlesStatus: "completed",
  probeStatus: "completed",
  activitySweptAt: null,
  activitySweepPages: null,
  circlesConfirmedByMemberId: "member-story",
  extrasCursor: null,
  followUpsScheduledAt: null,
  channelCount: STORY_CHANNELS.length,
  personCount: 17,
  invitedCount: 14,
  messagesImported: 0,
  threadsImported: 0,
  repliesImported: 0,
  conversationsPromoted: 0,
  channelsFolded: 0,
  filesTotal: 0,
  filesDownloaded: 0,
  filesSkipped: 0,
  filesFailed: 0,
  filesBytes: 0,
  bookmarksImported: 0,
  customEmojiCount: 38,
  customEmojiImported: 0,
  customEmojiSkipped: 0,
  memoryUnitsPlanned: 0,
  memoryUnitsDone: 0,
  memoriesImported: 0,
  keepExport: true,
  huddleTranscriptCount: 0,
  groupDmCount: 0,
  dmMessagesImported: 0,
  dmConversationsImported: 0,
  avatarsImported: 0,
  logoAppliedAt: null,
  detectedIntegrations: [],
  failedStage: null,
  failureCode: null,
  rateLimitedUntil: null,
  filesNextRunAt: null,
  filesEstimatedEndAt: null,
  messagesStartedAt: null,
  completedAt: null,
  dismissedAt: null,
  createdAt: 0,
  updatedAt: 0,
  groups: STORY_GROUPS,
  channels: STORY_CHANNELS,
  exportParts: [],
  sharedTeams: [],
  ...overrides,
});

const storyPerson = (
  id: string,
  inviteStatus: SlackImportPersonRow["inviteStatus"],
): SlackImportPersonRow => ({
  id,
  importId: STORY_IMPORT_ID,
  slackUserId: `U-${id}`,
  slackTeamId: null,
  displayName: id,
  realName: id,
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
  inviteDecision: inviteStatus === "invited" ? "invite" : "existing",
  inviteStatus,
  invitationId: null,
  invitedAt: null,
  createdAt: 0,
  updatedAt: 0,
  contact: undefined,
  matchedMember: undefined,
});

export const STORY_PEOPLE = [
  storyPerson("ada", "invited"),
  storyPerson("grace", "invited"),
  storyPerson("linus", "alreadyMember"),
  storyPerson("margaret", "alreadyMember"),
];
