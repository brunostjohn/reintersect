import type { APIRequest } from "@playwright/test";
import type {
  ChatImportChannelSkipReason,
  ChatImportInviteDecision,
  ChatImportInviteStatus,
  ChatImportSource,
  ChatImportStatus,
  ChatImportWizardStep,
  Prisma,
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

type SeedChatImportChannelEvidence = Pick<
  Prisma.ChatImportChannelUncheckedCreateInput,
  | "recentMessageCount"
  | "sampledMessageCount"
  | "botMessageCount"
  | "humanAuthorCount"
  | "botNames"
  | "activityCoveredSince"
  | "newestMessageAt"
>;

export interface SeedChatImportChannel {
  sourceChannelId: string;
  name: string;
  isGeneral?: boolean;
  isArchived?: boolean;
  memberSourceIds?: readonly string[];
  skipReason?: ChatImportChannelSkipReason;
  decision?: "fold";
  evidence?: SeedChatImportChannelEvidence;
}

export interface SeedChatImportPerson {
  sourceUserId: string;
  displayName: string;
  email?: string;
  isGuest?: boolean;
  inviteDecision?: ChatImportInviteDecision;
  inviteStatus?: ChatImportInviteStatus;
}

export interface SeedChatImportGroup {
  name: string;
  emoji?: string;
  isGeneral?: boolean;
  confirmed?: boolean;
  teamId?: string;
  channels: readonly string[];
}

export interface SeedChatImportOptions {
  orgId: string;
  createdByMemberId?: string;
  source?: ChatImportSource;
  status?: ChatImportStatus;
  wizardStep?: ChatImportWizardStep;
  sourceWorkspaceId?: string;
  channels?: readonly SeedChatImportChannel[];
  people?: readonly SeedChatImportPerson[];
  groups?: readonly SeedChatImportGroup[];
}

export const seedChatImport = async ({
  orgId,
  createdByMemberId,
  source = "oauth",
  status = "active",
  wizardStep = "export",
  sourceWorkspaceId = "T_FAKE",
  channels = [],
  people = [],
  groups = [],
}: SeedChatImportOptions) => {
  const now = new Date();
  const confirmedGroups = groups.filter((group) => group.confirmed ?? true);

  const chatImport = await prisma.chatImport.create({
    data: {
      organizationId: orgId,
      activeOrganizationId: status === "active" ? orgId : null,
      createdByMemberId,
      provider: "slack",
      source,
      status,
      wizardStep,
      sourceWorkspaceId,
      sourceWorkspaceName: "Fake Slack",
      sourceWorkspaceDomain: "fake-slack",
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
      prisma.chatImportGroup.create({
        data: {
          importId: chatImport.id,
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
  const groupIdFor = (sourceChannelId: string) =>
    groupRows[groups.findIndex((group) => group.channels.includes(sourceChannelId))]?.id ?? null;

  const folded = new Set(
    channels.filter((channel) => channel.decision === "fold").map((c) => c.sourceChannelId),
  );
  const channelRows = await Promise.all(
    channels.map((channel) => {
      const groupId = groupIdFor(channel.sourceChannelId);
      const merged =
        groups
          .find((group) => group.channels.includes(channel.sourceChannelId))
          ?.channels.filter((id) => !folded.has(id)).length ?? 0;

      return prisma.chatImportChannel.create({
        data: {
          importId: chatImport.id,
          sourceChannelId: channel.sourceChannelId,
          name: channel.name,
          isGeneral: channel.isGeneral ?? false,
          isArchived: channel.isArchived ?? false,
          memberSourceIds: [...(channel.memberSourceIds ?? [])],
          memberCount: channel.memberSourceIds?.length ?? 0,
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
      prisma.chatImportPerson.create({
        data: {
          importId: chatImport.id,
          sourceUserId: person.sourceUserId,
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
    importId: chatImport.id,
    groupIds: Object.fromEntries(groupRows.map((group) => [group.name, group.id])),
    channelIds: Object.fromEntries(
      channelRows.map((channel) => [channel.sourceChannelId, channel.id]),
    ),
    personIds: Object.fromEntries(personRows.map((person) => [person.sourceUserId, person.id])),
    cleanup: async () => {
      await prisma.chatImport.deleteMany({ where: { id: chatImport.id } });
    },
  };
};

export const advanceChatImport = (importId: string, patch: Prisma.ChatImportUpdateInput) =>
  prisma.chatImport.update({ where: { id: importId }, data: patch });

export interface SeedArchiveMessagesOptions {
  teamId: string;
  count: number;
  channels: readonly string[];
  withThread?: boolean;
  promotedPostId?: string;
}

export interface SeededArchiveMessage {
  id: string;
  sourceChannelId: string;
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
  const group = await prisma.chatImportGroup.findFirstOrThrow({
    where: { teamId },
    include: {
      import: { include: { channels: true, people: { where: { isBot: false } } } },
    },
  });
  const { import: chatImport } = group;
  const channelNames = new Map(
    chatImport.channels.map((channel) => [channel.sourceChannelId, channel.name]),
  );
  const newestAt = Date.now() - ARCHIVE_NEWEST_OFFSET_MS;
  const threadIndex = count - 1 - ARCHIVE_THREAD_POSITION_FROM_NEWEST;

  const messages = Array.from({ length: count }, (_, index): SeededArchiveMessage => {
    const sourceChannelId = channels[index % channels.length] ?? "";
    const createdAt = newestAt - (count - 1 - index) * ARCHIVE_MESSAGE_SPACING_MS;

    return {
      id: createId(),
      sourceChannelId,
      text: `Archived message ${index + 1} in #${channelNames.get(sourceChannelId)}`,
      createdAt,
    };
  });
  const threadParent = withThread ? messages[threadIndex] : undefined;
  const replies = Array.from(
    { length: threadParent ? ARCHIVE_THREAD_REPLIES : 0 },
    (_, index): SeededArchiveMessage => ({
      id: createId(),
      sourceChannelId: threadParent?.sourceChannelId ?? "",
      text: `Thread reply ${index + 1}`,
      createdAt: (threadParent?.createdAt ?? 0) + (index + 1) * ARCHIVE_REPLY_SPACING_MS,
    }),
  );
  const sourceThreadId = threadParent ? archiveTs(threadParent.createdAt, threadIndex) : null;
  const latestReplyAt = replies.at(-1)?.createdAt;

  const baseRow = (message: SeededArchiveMessage, sequence: number) => {
    const author = chatImport.people[sequence % chatImport.people.length];

    return {
      id: message.id,
      organizationId: chatImport.organizationId,
      importId: chatImport.id,
      provider: chatImport.provider,
      teamId,
      sourceChannelId: message.sourceChannelId,
      sourceChannelName: channelNames.get(message.sourceChannelId) ?? message.sourceChannelId,
      sourceMessageId: archiveTs(message.createdAt, sequence),
      authorId: author?.id ?? null,
      authorSourceUserId: author?.sourceUserId ?? null,
      plainText: message.text,
      createdAt: new Date(message.createdAt),
    };
  };
  const parentFields = {
    kind: "threadParent" as const,
    sourceThreadId,
    replyCount: replies.length,
    latestReplyAt: latestReplyAt === undefined ? null : new Date(latestReplyAt),
    postId: promotedPostId,
    promotedAt: promotedPostId === undefined ? null : new Date(),
  };

  await prisma.chatArchiveMessage.createMany({
    data: [
      ...messages.map((message, index) =>
        message === threadParent
          ? { ...baseRow(message, index), ...parentFields }
          : { ...baseRow(message, index), kind: "message" as const },
      ),
      ...replies.map((reply, index) => ({
        ...baseRow(reply, count + index),
        kind: "threadReply" as const,
        sourceThreadId,
      })),
    ],
  });

  const everyRow = [...messages, ...replies];

  await Promise.all(
    channels.map((sourceChannelId) => {
      const rows = everyRow.filter((row) => row.sourceChannelId === sourceChannelId);

      return prisma.chatImportChannel.update({
        where: { importId_sourceChannelId: { importId: chatImport.id, sourceChannelId } },
        data: {
          messagesImported: rows.length,
          newestMessageAt: new Date(Math.max(...rows.map((row) => row.createdAt))),
        },
      });
    }),
  );
  await prisma.chatImport.update({
    where: { id: chatImport.id },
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

export const readChatImport = (orgId: string) =>
  prisma.chatImport.findFirstOrThrow({
    where: { organizationId: orgId },
    orderBy: { createdAt: "desc" },
    include: IMPORT_DETAIL,
  });

export const countChatImportsForUser = (email: string) =>
  prisma.chatImport.count({
    where: { organization: { members: { some: { user: { email } } } } },
  });

export const readChatImportForUser = (email: string) =>
  prisma.chatImport.findFirstOrThrow({
    where: { organization: { members: { some: { user: { email } } } } },
    orderBy: { createdAt: "desc" },
    include: IMPORT_DETAIL,
  });

interface CreateChatImportWorkspaceOptions {
  apiRequest: APIRequest;
}

export const createChatImportWorkspace = async ({
  apiRequest,
}: CreateChatImportWorkspaceOptions) => {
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
