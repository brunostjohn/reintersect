import type { QueryClient } from "@tanstack/svelte-query";
import type { ChatImportRow } from "$lib/components/chatImport/types";
import type { DiscordAnnounceChannelRow, DiscordAnnounceMutationSnapshot } from "./types";
import {
  DiscordAnnounceChannelGoneError,
  DiscordAnnounceMissingAccessError,
} from "@reintersect/backend/client";
import { Option } from "effect";
import { storyImportRow } from "$lib/components/chatImport/story/slackStoryFixtures";
import {
  DISCORD_ANNOUNCE_MUTATION_KEY,
  DISCORD_SKIP_ANNOUNCEMENT_MUTATION_KEY,
} from "./announceOutcome";

const STORY_IMPORT_ID = "import-story";

export const STORY_DISCORD_PERMALINK = "https://discord.com/channels/1100/1200/1300";

export const STORY_DISCORD_LONG_TEXT = [
  "Hi everyone, we're moving from Discord to Reintersect. From now on we'll talk in Acme, and our channels are already set up there as circles.",
  "Why: threads here scroll away before anyone decides anything, and half of what we agree on lives in someone's DMs. Reintersect keeps every conversation in a circle, turns the ones that matter into a decision with the reasons attached, and lets our agents pick up the work from there.",
  "What moves: the last 90 days of #general, #help, #showcase and the build channels, with replies, files and reactions. Voice channels and anything older stay here, and this server stays open for a while so nothing gets lost.",
  "What to do: press the button below and sign in with your Discord account. You land in the circles you were already active in. If the button says you're not on the list yet, ping me and I'll add you.",
  "See you on the other side.",
].join("\n\n");

interface StoryChannelOptions {
  readonly id: string;
  readonly name: string;
  readonly sourceChannelId?: string;
  readonly kind?: DiscordAnnounceChannelRow["kind"];
  readonly categoryName?: string | null;
  readonly isGeneral?: boolean;
}

const storyChannel = ({
  id,
  name,
  sourceChannelId = `discord-${id}`,
  kind = "text",
  categoryName = null,
  isGeneral = false,
}: StoryChannelOptions): DiscordAnnounceChannelRow => ({
  id,
  importId: STORY_IMPORT_ID,
  sourceChannelId,
  kind,
  name,
  topic: "",
  purpose: "",
  memberCount: 120,
  memberSourceIds: [],
  membersUnknown: false,
  isArchived: false,
  isPrivate: false,
  isGeneral,
  sourceCreatedAt: null,
  categoryName,
  sourceParentId: null,
  postCount: null,
  historyCrawledAt: null,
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

export const STORY_DISCORD_CHANNELS = [
  storyChannel({
    id: "general",
    name: "general",
    sourceChannelId: "1200",
    categoryName: "Text channels",
    isGeneral: true,
  }),
  storyChannel({
    id: "announcements",
    name: "announcements",
    kind: "announcement",
    categoryName: "Info",
  }),
  storyChannel({ id: "help", name: "help", categoryName: "Support" }),
  storyChannel({ id: "introductions", name: "introductions", categoryName: "Community" }),
  storyChannel({ id: "showcase", name: "showcase", categoryName: "Community" }),
  storyChannel({
    id: "release-notes-and-changelog",
    name: "release-notes-and-changelog-for-the-desktop-app",
    kind: "announcement",
    categoryName: "Product updates and roadmap",
  }),
];

export const storyDiscordRow = (overrides: Partial<ChatImportRow> = {}) =>
  storyImportRow({
    provider: "discord",
    source: "oauth",
    wizardStep: "announce",
    sourceWorkspaceId: "1100",
    sourceWorkspaceName: "Acme Community",
    sourceWorkspaceDomain: null,
    sourceEmailDomain: null,
    sourceWorkspaceIconUrl: null,
    invitedCount: 0,
    joinToken: "join-story",
    groups: [],
    channels: [],
    ...overrides,
  });

export const STORY_DISCORD_SENT_ROW = storyDiscordRow({
  wizardStep: "extras",
  announcedAt: Date.UTC(2026, 9, 3, 14, 20),
  announcementPermalink: STORY_DISCORD_PERMALINK,
});

const MUTATION_DEFAULTS = {
  context: undefined,
  data: undefined,
  error: null,
  failureCount: 0,
  failureReason: null,
  isPaused: false,
  submittedAt: 1,
};

const ANNOUNCED_GENERAL = { importId: STORY_IMPORT_ID, channelId: "general", text: "Hi everyone" };

const storyFailure = (failure: object) =>
  Object.assign(new Error("Story announcement failure"), { _tag: "EffectQueryFailure", failure });

const seedAnnounce =
  (state: Omit<DiscordAnnounceMutationSnapshot, "variables">) => (client: QueryClient) => {
    client
      .getMutationCache()
      .build(
        client,
        { mutationKey: DISCORD_ANNOUNCE_MUTATION_KEY },
        { ...MUTATION_DEFAULTS, ...state, variables: ANNOUNCED_GENERAL },
      );
  };

export const SEED_SENDING = seedAnnounce({ status: "pending", data: undefined, error: null });

export const SEED_SENT = seedAnnounce({
  status: "success",
  data: { messageUrl: Option.some(STORY_DISCORD_PERMALINK) },
  error: null,
});

export const SEED_MISSING_ACCESS = seedAnnounce({
  status: "error",
  data: undefined,
  error: storyFailure(new DiscordAnnounceMissingAccessError()),
});

export const SEED_CHANNEL_GONE = seedAnnounce({
  status: "error",
  data: undefined,
  error: storyFailure(new DiscordAnnounceChannelGoneError()),
});

export const SEED_FAILED = seedAnnounce({
  status: "error",
  data: undefined,
  error: new Error("Discord could not post the announcement"),
});

export const SEED_SKIPPING = (client: QueryClient) => {
  client
    .getMutationCache()
    .build(
      client,
      { mutationKey: DISCORD_SKIP_ANNOUNCEMENT_MUTATION_KEY },
      { ...MUTATION_DEFAULTS, status: "pending", variables: STORY_IMPORT_ID },
    );
};
