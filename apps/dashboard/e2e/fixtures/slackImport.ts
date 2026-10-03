import type { APIRequest } from "@playwright/test";
import type {
  Prisma,
  SlackImportChannelSkipReason,
  SlackImportInviteDecision,
  SlackImportInviteStatus,
  SlackImportSource,
  SlackImportStatus,
  SlackImportWizardStep,
} from "@reintersect/database/generatedClient";
import { createId } from "@paralleldrive/cuid2";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@reintersect/database";
import { createAuthenticatedSession, signOutAuthenticatedSession } from "$e2e/fixtures/authSession";
import { createTestUser, createTestWorkspace } from "$e2e/fixtures/db";
import { shortId } from "$e2e/fixtures/shortId";

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL, max: 1 });
const prisma = new PrismaClient({ adapter });

const ARCHIVE_MESSAGE_SPACING_MS = 4 * 60 * 60 * 1000;
const ARCHIVE_NEWEST_OFFSET_MS = 30 * 60 * 1000;
const ARCHIVE_REPLY_SPACING_MS = 10 * 60 * 1000;
const ARCHIVE_THREAD_REPLIES = 3;
const ARCHIVE_THREAD_POSITION_FROM_NEWEST = 2;

interface ChannelDecisionOptions {
  groupId: string | null;
  merged: number;
}

const channelDecision = ({ groupId, merged }: ChannelDecisionOptions) => {
  if (groupId === null) return "skip" as const;

  return merged > 1 ? ("merge" as const) : ("keep" as const);
};

type SeedSlackImportChannelEvidence = Pick<
  Prisma.SlackImportChannelUncheckedCreateInput,
  | "recentMessageCount"
  | "sampledMessageCount"
  | "botMessageCount"
  | "humanAuthorCount"
  | "botNames"
  | "activityCoveredSince"
  | "newestMessageAt"
>;

export interface SeedSlackImportChannel {
  slackChannelId: string;
  name: string;
  isGeneral?: boolean;
  isArchived?: boolean;
  memberSlackIds?: readonly string[];
  skipReason?: SlackImportChannelSkipReason;
  decision?: "fold";
  evidence?: SeedSlackImportChannelEvidence;
}

export interface SeedSlackImportPerson {
  slackUserId: string;
  displayName: string;
  email?: string;
  isGuest?: boolean;
  inviteDecision?: SlackImportInviteDecision;
  inviteStatus?: SlackImportInviteStatus;
}

export interface SeedSlackImportGroup {
  name: string;
  emoji?: string;
  isGeneral?: boolean;
  confirmed?: boolean;
  teamId?: string;
  channels: readonly string[];
}

export interface SeedSlackImportOptions {
  orgId: string;
  createdByMemberId?: string;
  source?: SlackImportSource;
  status?: SlackImportStatus;
  wizardStep?: SlackImportWizardStep;
  slackTeamId?: string;
  channels?: readonly SeedSlackImportChannel[];
  people?: readonly SeedSlackImportPerson[];
  groups?: readonly SeedSlackImportGroup[];
}

export const seedSlackImport = async ({
  orgId,
  createdByMemberId,
  source = "oauth",
  status = "active",
  wizardStep = "export",
  slackTeamId = "T_FAKE",
  channels = [],
  people = [],
  groups = [],
}: SeedSlackImportOptions) => {
  const now = new Date();
  const confirmedGroups = groups.filter((group) => group.confirmed ?? true);

  const slackImport = await prisma.slackImport.create({
    data: {
      organizationId: orgId,
      activeOrganizationId: status === "active" ? orgId : null,
      createdByMemberId,
      source,
      status,
      wizardStep,
      slackTeamId,
      slackTeamName: "Fake Slack",
      slackTeamDomain: "fake-slack",
      connectedAt: source === "oauth" ? now : null,
      snapshotStatus: "completed",
      proposalStatus: "completed",
      channelCount: channels.length,
      personCount: people.length,
      circlesConfirmedAt: confirmedGroups.length > 0 ? now : null,
    },
  });

  const groupRows = await Promise.all(
    groups.map((group, position) =>
      prisma.slackImportGroup.create({
        data: {
          importId: slackImport.id,
          name: group.name,
          emoji: group.emoji ?? "💬",
          isGeneral: group.isGeneral ?? false,
          position,
          confirmed: group.confirmed ?? true,
          teamId: group.teamId,
        },
      }),
    ),
  );
  const groupIdFor = (slackChannelId: string) =>
    groupRows[groups.findIndex((group) => group.channels.includes(slackChannelId))]?.id ?? null;

  const folded = new Set(
    channels.filter((channel) => channel.decision === "fold").map((c) => c.slackChannelId),
  );
  const channelRows = await Promise.all(
    channels.map((channel) => {
      const groupId = groupIdFor(channel.slackChannelId);
      const merged =
        groups
          .find((group) => group.channels.includes(channel.slackChannelId))
          ?.channels.filter((id) => !folded.has(id)).length ?? 0;

      return prisma.slackImportChannel.create({
        data: {
          importId: slackImport.id,
          slackChannelId: channel.slackChannelId,
          name: channel.name,
          isGeneral: channel.isGeneral ?? false,
          isArchived: channel.isArchived ?? false,
          memberSlackIds: [...(channel.memberSlackIds ?? [])],
          memberCount: channel.memberSlackIds?.length ?? 0,
          groupId,
          decision: channel.decision === "fold" ? "fold" : channelDecision({ groupId, merged }),
          skipReason: groupId === null ? (channel.skipReason ?? "user") : null,
          ...channel.evidence,
        },
      });
    }),
  );

  const personRows = await Promise.all(
    people.map((person) =>
      prisma.slackImportPerson.create({
        data: {
          importId: slackImport.id,
          slackUserId: person.slackUserId,
          displayName: person.displayName,
          realName: person.displayName,
          isGuest: person.isGuest ?? false,
          inviteDecision: person.inviteDecision ?? (person.isGuest ? "skip" : "invite"),
          inviteStatus: person.inviteStatus ?? "notInvited",
          contact: { create: { email: person.email ?? null } },
        },
      }),
    ),
  );

  return {
    importId: slackImport.id,
    groupIds: Object.fromEntries(groupRows.map((group) => [group.name, group.id])),
    channelIds: Object.fromEntries(
      channelRows.map((channel) => [channel.slackChannelId, channel.id]),
    ),
    personIds: Object.fromEntries(personRows.map((person) => [person.slackUserId, person.id])),
    cleanup: async () => {
      await prisma.slackImport.deleteMany({ where: { id: slackImport.id } });
    },
  };
};

export const advanceSlackImport = (importId: string, patch: Prisma.SlackImportUpdateInput) =>
  prisma.slackImport.update({ where: { id: importId }, data: patch });

export interface SeedArchiveMessagesOptions {
  teamId: string;
  count: number;
  channels: readonly string[];
  withThread?: boolean;
  promotedPostId?: string;
}

export interface SeededArchiveMessage {
  id: string;
  slackChannelId: string;
  text: string;
  createdAt: number;
}

const archiveTs = (createdAt: number, sequence: number) =>
  `${Math.floor(createdAt / 1000)}.${String(sequence).padStart(6, "0")}`;

export const seedArchiveMessages = async ({
  teamId,
  count,
  channels,
  withThread = false,
  promotedPostId,
}: SeedArchiveMessagesOptions) => {
  const group = await prisma.slackImportGroup.findFirstOrThrow({
    where: { teamId },
    include: {
      import: { include: { channels: true, people: { where: { isBot: false } } } },
    },
  });
  const { import: slackImport } = group;
  const channelNames = new Map(
    slackImport.channels.map((channel) => [channel.slackChannelId, channel.name]),
  );
  const newestAt = Date.now() - ARCHIVE_NEWEST_OFFSET_MS;
  const threadIndex = count - 1 - ARCHIVE_THREAD_POSITION_FROM_NEWEST;

  const messages = Array.from({ length: count }, (_, index): SeededArchiveMessage => {
    const slackChannelId = channels[index % channels.length] ?? "";
    const createdAt = newestAt - (count - 1 - index) * ARCHIVE_MESSAGE_SPACING_MS;

    return {
      id: createId(),
      slackChannelId,
      text: `Archived message ${index + 1} in #${channelNames.get(slackChannelId)}`,
      createdAt,
    };
  });
  const threadParent = withThread ? messages[threadIndex] : undefined;
  const replies = Array.from(
    { length: threadParent ? ARCHIVE_THREAD_REPLIES : 0 },
    (_, index): SeededArchiveMessage => ({
      id: createId(),
      slackChannelId: threadParent?.slackChannelId ?? "",
      text: `Thread reply ${index + 1}`,
      createdAt: (threadParent?.createdAt ?? 0) + (index + 1) * ARCHIVE_REPLY_SPACING_MS,
    }),
  );
  const threadTs = threadParent ? archiveTs(threadParent.createdAt, threadIndex) : null;
  const latestReplyAt = replies.at(-1)?.createdAt;

  const baseRow = (message: SeededArchiveMessage, sequence: number) => {
    const author = slackImport.people[sequence % slackImport.people.length];

    return {
      id: message.id,
      organizationId: slackImport.organizationId,
      importId: slackImport.id,
      teamId,
      slackChannelId: message.slackChannelId,
      slackChannelName: channelNames.get(message.slackChannelId) ?? message.slackChannelId,
      ts: archiveTs(message.createdAt, sequence),
      authorId: author?.id ?? null,
      authorSlackUserId: author?.slackUserId ?? null,
      plainText: message.text,
      createdAt: new Date(message.createdAt),
    };
  };
  const parentFields = {
    kind: "threadParent" as const,
    threadTs,
    replyCount: replies.length,
    latestReplyAt: latestReplyAt === undefined ? null : new Date(latestReplyAt),
    postId: promotedPostId,
    promotedAt: promotedPostId === undefined ? null : new Date(),
  };

  await prisma.slackArchiveMessage.createMany({
    data: [
      ...messages.map((message, index) =>
        message === threadParent
          ? { ...baseRow(message, index), ...parentFields }
          : { ...baseRow(message, index), kind: "message" as const },
      ),
      ...replies.map((reply, index) => ({
        ...baseRow(reply, count + index),
        kind: "threadReply" as const,
        threadTs,
      })),
    ],
  });

  const everyRow = [...messages, ...replies];

  await Promise.all(
    channels.map((slackChannelId) => {
      const rows = everyRow.filter((row) => row.slackChannelId === slackChannelId);

      return prisma.slackImportChannel.update({
        where: { importId_slackChannelId: { importId: slackImport.id, slackChannelId } },
        data: {
          messagesImported: rows.length,
          newestMessageAt: new Date(Math.max(...rows.map((row) => row.createdAt))),
        },
      });
    }),
  );
  await prisma.slackImport.update({
    where: { id: slackImport.id },
    data: {
      messagesImported: { increment: everyRow.length },
      threadsImported: { increment: replies.length > 0 ? 1 : 0 },
      repliesImported: { increment: replies.length },
    },
  });

  return { messages, replies, threadParent, totalRows: everyRow.length };
};

const IMPORT_DETAIL = {
  groups: { include: { team: true, channels: true }, orderBy: { position: "asc" as const } },
  channels: { orderBy: { name: "asc" as const } },
  people: true,
};

export const readSlackImport = (orgId: string) =>
  prisma.slackImport.findFirstOrThrow({
    where: { organizationId: orgId },
    orderBy: { createdAt: "desc" },
    include: IMPORT_DETAIL,
  });

export const countSlackImportsForUser = (email: string) =>
  prisma.slackImport.count({
    where: { organization: { members: { some: { user: { email } } } } },
  });

export const readSlackImportForUser = (email: string) =>
  prisma.slackImport.findFirstOrThrow({
    where: { organization: { members: { some: { user: { email } } } } },
    orderBy: { createdAt: "desc" },
    include: IMPORT_DETAIL,
  });

interface CreateSlackImportWorkspaceOptions {
  apiRequest: APIRequest;
}

export const createSlackImportWorkspace = async ({
  apiRequest,
}: CreateSlackImportWorkspaceOptions) => {
  const runId = shortId();
  const workspace = await createTestWorkspace({
    name: `E2E Slack ${runId}`,
    slug: `e2e-slack-${runId}`.toLowerCase(),
  });
  const owner = await createTestUser({
    email: `e2e-slack-owner-${runId}@reintersect.com`,
    firstName: "Slack",
    lastName: "Owner",
    organizationId: workspace.id,
    role: "owner",
  });
  const session = await createAuthenticatedSession({
    apiRequest,
    email: owner.email,
    expectedOrganizationId: workspace.id,
  });

  return {
    workspace,
    owner,
    storageState: session.storageState,
    cleanup: async () => {
      await signOutAuthenticatedSession(session.requestContext);
      await owner.deleteUser();
      await workspace.deleteWorkspace();
    },
  };
};
