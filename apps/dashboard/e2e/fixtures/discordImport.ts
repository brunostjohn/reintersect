import type { APIRequest, Browser, Page } from "@playwright/test";
import type { ChatImportChannelKind, Prisma } from "@reintersect/database/generatedClient";
import type { TestCircle } from "$e2e/fixtures/db";
import { randomBytes } from "node:crypto";
import { createId } from "@paralleldrive/cuid2";
import { PrismaPg } from "@prisma/adapter-pg";
import { archiveMessageId } from "@reintersect/chat-import/ids";
import { PrismaClient } from "@reintersect/database";
import { msToSnowflake } from "@reintersect/discord-export";
import { Array, Option, pipe } from "effect";
import {
  FAKE_DISCORD_BOTS,
  FAKE_DISCORD_CHANNELS,
  FAKE_DISCORD_GUILD_ICON,
  FAKE_DISCORD_GUILD_NAME,
  FAKE_DISCORD_INSTALLER,
  FAKE_DISCORD_PEOPLE,
} from "$e2e/fakeDiscord/guild";
import {
  FAKE_DISCORD_INSTALL_OVERRIDES,
  fakeDiscordOrigin,
  mintFakeDiscordGuildId,
} from "$e2e/fakeDiscord/server";
import { createAuthenticatedSession, signOutAuthenticatedSession } from "$e2e/fixtures/authSession";
import { DESKTOP_CONTEXT_OPTIONS } from "$e2e/fixtures/browserContext";
import {
  type SeedChatImportChannel,
  type SeedChatImportOptions,
  type SeedChatImportPerson,
  seedChatImport,
} from "$e2e/fixtures/chatImport";
import {
  addMemberToOrganization,
  createPost,
  createTestUserWithoutWorkspace,
} from "$e2e/fixtures/db";
import { shortId } from "$e2e/fixtures/shortId";

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL, max: 1 });
const prisma = new PrismaClient({ adapter });

const JOIN_TOKEN_BYTES = 24;

const DISCORD_PROVIDER_ID = "discord";

export interface SeedDiscordImportChannel extends SeedChatImportChannel {
  kind?: ChatImportChannelKind;
  categoryName?: string;
  sourceParentId?: string;
  postCount?: number;
  isPrivate?: boolean;
}

export interface SeedDiscordImportPerson extends SeedChatImportPerson {
  username?: string;
  avatarUrl?: string;
  isBot?: boolean;
}

const { ada, grace, linus, margaret } = FAKE_DISCORD_PEOPLE;

const EVERYONE = [ada.id, grace.id, linus.id, margaret.id];

const TEXT = { categoryName: "Text Channels", sourceParentId: FAKE_DISCORD_CHANNELS.textCategory };

export const FAKE_DISCORD_IMPORT_CHANNELS: readonly SeedDiscordImportChannel[] = [
  {
    sourceChannelId: FAKE_DISCORD_CHANNELS.general,
    name: "general",
    isGeneral: true,
    memberSourceIds: EVERYONE,
    ...TEXT,
  },
  {
    sourceChannelId: FAKE_DISCORD_CHANNELS.engineering,
    name: "engineering",
    memberSourceIds: [ada.id, linus.id, grace.id],
    ...TEXT,
  },
  {
    sourceChannelId: FAKE_DISCORD_CHANNELS.announcements,
    name: "announcements",
    kind: "announcement",
    memberSourceIds: [ada.id],
    ...TEXT,
  },
  {
    sourceChannelId: FAKE_DISCORD_CHANNELS.leads,
    name: "leads",
    isPrivate: true,
    memberSourceIds: [ada.id, grace.id],
    ...TEXT,
  },
  {
    sourceChannelId: FAKE_DISCORD_CHANNELS.help,
    name: "help",
    kind: "forum",
    postCount: 3,
    memberSourceIds: EVERYONE,
    categoryName: "Community",
    sourceParentId: FAKE_DISCORD_CHANNELS.communityCategory,
  },
];

export const FAKE_DISCORD_IMPORT_PEOPLE: readonly SeedDiscordImportPerson[] = [
  ...Array.map([ada, grace, linus, margaret], (person) => ({
    sourceUserId: person.id,
    displayName: person.global_name ?? person.username,
    username: person.username,
  })),
  {
    sourceUserId: FAKE_DISCORD_BOTS.weatherly.id,
    displayName: "Weatherly",
    username: "Weatherly",
    isBot: true,
    inviteDecision: "skip",
  },
];

const guildIconUrl = (guildId: string) =>
  pipe(
    Option.fromNullable(process.env.DISCORD_CDN_BASE_URL),
    Option.map((cdn) => `${cdn}/icons/${guildId}/${FAKE_DISCORD_GUILD_ICON}.png?size=256`),
    Option.getOrNull,
  );

export interface SeedDiscordImportOptions extends Omit<SeedChatImportOptions, "sourceWorkspaceId"> {
  guildId?: string;
  installerSourceUserId?: string;
  channels?: readonly SeedDiscordImportChannel[];
  people?: readonly SeedDiscordImportPerson[];
  joinLink?: "open" | "disabled";
}

export const seedDiscordImport = async ({
  guildId = mintFakeDiscordGuildId(),
  installerSourceUserId = FAKE_DISCORD_INSTALLER.id,
  channels = [],
  people = [],
  joinLink,
  ...options
}: SeedDiscordImportOptions) => {
  const seeded = await seedChatImport({
    ...options,
    sourceWorkspaceId: guildId,
    channels,
    people: Array.map(people, (person) =>
      person.isBot && person.inviteDecision === undefined
        ? { ...person, inviteDecision: "skip" as const }
        : person,
    ),
  });
  const joinToken =
    joinLink === undefined ? null : randomBytes(JOIN_TOKEN_BYTES).toString("base64url");

  await prisma.chatImport.update({
    where: { id: seeded.importId },
    data: {
      provider: "discord",
      sourceWorkspaceName: FAKE_DISCORD_GUILD_NAME,
      sourceWorkspaceDomain: null,
      sourceWorkspaceIconUrl: guildIconUrl(guildId),
      joinToken,
      joinLinkDisabledAt: joinLink === "disabled" ? new Date() : null,
      private: {
        upsert: {
          create: { sourceUserId: installerSourceUserId },
          update: { sourceUserId: installerSourceUserId },
        },
      },
    },
  });
  await Promise.all([
    ...Array.map(channels, (channel) =>
      prisma.chatImportChannel.update({
        where: {
          importId_sourceChannelId: {
            importId: seeded.importId,
            sourceChannelId: channel.sourceChannelId,
          },
        },
        data: {
          kind: channel.kind ?? "text",
          categoryName: channel.categoryName ?? null,
          sourceParentId: channel.sourceParentId ?? null,
          postCount: channel.postCount ?? null,
          isPrivate: channel.isPrivate ?? false,
        },
      }),
    ),
    ...Array.map(people, (person) =>
      prisma.chatImportPerson.update({
        where: {
          importId_sourceUserId: { importId: seeded.importId, sourceUserId: person.sourceUserId },
        },
        data: {
          username: person.username ?? null,
          avatarUrl: person.avatarUrl ?? null,
          isBot: person.isBot ?? false,
        },
      }),
    ),
  ]);

  return { ...seeded, guildId, joinToken };
};

export interface AdvanceDiscordImportOptions {
  importId: string;
  crawledChannelIds?: readonly string[];
  patch?: Prisma.ChatImportUpdateInput;
}

export const advanceDiscordImport = async ({
  importId,
  crawledChannelIds = [],
  patch = {},
}: AdvanceDiscordImportOptions) => {
  await prisma.chatImportChannel.updateMany({
    where: { importId, sourceChannelId: { in: [...crawledChannelIds] }, historyCrawledAt: null },
    data: { historyCrawledAt: new Date() },
  });

  const historyChannelsDone = await prisma.chatImportChannel.count({
    where: { importId, historyCrawledAt: { not: null } },
  });

  return prisma.chatImport.update({
    where: { id: importId },
    data: { historyChannelsDone, ...patch },
  });
};

const ARCHIVE_MESSAGE_SPACING_MS = 4 * 60 * 60 * 1000;
const ARCHIVE_NEWEST_OFFSET_MS = 30 * 60 * 1000;
const ARCHIVE_REPLY_SPACING_MS = 10 * 60 * 1000;
const ARCHIVE_THREAD_POSITION_FROM_NEWEST = 2;
const FORUM_POST_SPACING_MS = 6 * 60 * 60 * 1000;
const FORUM_SEQUENCE = 100_000;

export interface SeededDiscordArchiveMessage {
  id: string;
  sourceChannelId: string;
  sourceMessageId: string;
  text: string;
  createdAt: number;
}

export interface SeedDiscordArchiveThread {
  title: string;
  replies: number;
}

export interface SeedDiscordArchiveMessagesOptions {
  teamId: string;
  channels: readonly string[];
  count: number;
  thread?: SeedDiscordArchiveThread;
  forum?: { channelId: string; posts: readonly SeedDiscordArchiveThread[] };
  withReply?: boolean;
  promotedPostId?: string;
}

interface ArchiveDraftOptions {
  importId: string;
  sourceChannelId: string;
  text: string;
  createdAt: number;
  sequence: number;
}

const archiveDraft = ({
  importId,
  sourceChannelId,
  text,
  createdAt,
  sequence,
}: ArchiveDraftOptions) => {
  const sourceMessageId = (BigInt(msToSnowflake(createdAt)) + BigInt(sequence)).toString();

  return {
    id: archiveMessageId({ importId, sourceChannelId, sourceMessageId }),
    sourceChannelId,
    sourceMessageId,
    text,
    createdAt,
  };
};

interface ArchiveRowSpec {
  message: SeededDiscordArchiveMessage;
  kind: "message" | "threadParent" | "threadReply";
  sourceThreadId?: string;
  threadTitle?: string;
  replies?: readonly SeededDiscordArchiveMessage[];
  replyToSourceMessageId?: string;
  postId?: string;
}

interface ArchiveThreadOptions {
  importId: string;
  parent: SeededDiscordArchiveMessage;
  title: string;
  replies: number;
  postId?: string;
}

const archiveThread = ({ importId, parent, title, replies, postId }: ArchiveThreadOptions) => {
  const replyDrafts = Array.makeBy(replies, (index) =>
    archiveDraft({
      importId,
      sourceChannelId: parent.sourceChannelId,
      text: `Reply ${index + 1} to ${title}`,
      createdAt: parent.createdAt + (index + 1) * ARCHIVE_REPLY_SPACING_MS,
      sequence: index + 1,
    }),
  );
  const sourceThreadId = parent.sourceMessageId;

  return [
    {
      message: parent,
      kind: "threadParent",
      sourceThreadId,
      threadTitle: title,
      replies: replyDrafts,
      postId,
    },
    ...Array.map(replyDrafts, (message) => ({
      message,
      kind: "threadReply" as const,
      sourceThreadId,
    })),
  ] satisfies ArchiveRowSpec[];
};

export const seedDiscordArchiveMessages = async ({
  teamId,
  channels,
  count,
  thread,
  forum,
  withReply = false,
  promotedPostId,
}: SeedDiscordArchiveMessagesOptions) => {
  const { import: chatImport } = await prisma.chatImportGroup.findFirstOrThrow({
    where: { teamId },
    include: {
      import: { include: { channels: true, people: { where: { isBot: false } } } },
    },
  });
  const channelNames = new Map(
    chatImport.channels.map((channel) => [channel.sourceChannelId, channel.name]),
  );
  const newestAt = Date.now() - ARCHIVE_NEWEST_OFFSET_MS;
  const messages = Array.makeBy(count, (index) => {
    const sourceChannelId = channels[index % channels.length] ?? "";

    return archiveDraft({
      importId: chatImport.id,
      sourceChannelId,
      text: `Archived message ${index + 1} in #${channelNames.get(sourceChannelId)}`,
      createdAt: newestAt - (count - 1 - index) * ARCHIVE_MESSAGE_SPACING_MS,
      sequence: index,
    });
  });
  const threadIndex = thread ? count - 1 - ARCHIVE_THREAD_POSITION_FROM_NEWEST : -1;
  const reply = Option.flatMap(
    Option.filter(Array.last(messages), () => withReply),
    (last) =>
      Option.map(
        Array.findLast(
          Array.dropRight(messages, 1),
          ({ sourceChannelId }) => sourceChannelId === last.sourceChannelId,
        ),
        (target) => ({ message: last, target }),
      ),
  );

  const specs: ArchiveRowSpec[] = [
    ...Array.flatMap(messages, (message, index): ArchiveRowSpec[] =>
      index === threadIndex && thread
        ? archiveThread({
            importId: chatImport.id,
            parent: message,
            ...thread,
            postId: promotedPostId,
          })
        : [
            {
              message,
              kind: "message",
              replyToSourceMessageId: Option.getOrUndefined(
                Option.map(
                  Option.filter(reply, (found) => found.message === message),
                  ({ target }) => target.sourceMessageId,
                ),
              ),
            },
          ],
    ),
    ...Array.flatMap(forum?.posts ?? [], (post, index) =>
      archiveThread({
        importId: chatImport.id,
        parent: archiveDraft({
          importId: chatImport.id,
          sourceChannelId: forum?.channelId ?? "",
          text: `${post.title}: first post`,
          createdAt: newestAt - (index + 1) * FORUM_POST_SPACING_MS,
          sequence: FORUM_SEQUENCE + index,
        }),
        ...post,
      }),
    ),
  ];
  const rows = Array.map(specs, (spec, index) => {
    const author = chatImport.people[index % Math.max(chatImport.people.length, 1)];

    return {
      id: spec.message.id,
      organizationId: chatImport.organizationId,
      importId: chatImport.id,
      provider: "discord" as const,
      teamId,
      sourceChannelId: spec.message.sourceChannelId,
      sourceChannelName:
        channelNames.get(spec.message.sourceChannelId) ?? spec.message.sourceChannelId,
      sourceMessageId: spec.message.sourceMessageId,
      sourceThreadId: spec.sourceThreadId ?? null,
      replyToSourceMessageId: spec.replyToSourceMessageId ?? null,
      threadTitle: spec.threadTitle ?? null,
      kind: spec.kind,
      authorId: author?.id ?? null,
      authorSourceUserId: author?.sourceUserId ?? null,
      plainText: spec.message.text,
      replyCount: spec.replies?.length ?? 0,
      latestReplyAt: Option.getOrNull(
        Option.map(Array.last(spec.replies ?? []), ({ createdAt }) => new Date(createdAt)),
      ),
      postId: spec.postId ?? null,
      promotedAt: spec.postId === undefined ? null : new Date(),
      createdAt: new Date(spec.message.createdAt),
    };
  });

  await prisma.chatArchiveMessage.createMany({ data: rows });
  await Promise.all(
    Array.map(
      Array.dedupe(Array.map(specs, ({ message }) => message.sourceChannelId)),
      (sourceChannelId) => {
        const inChannel = Array.filter(
          specs,
          ({ message }) => message.sourceChannelId === sourceChannelId,
        );

        return prisma.chatImportChannel.update({
          where: { importId_sourceChannelId: { importId: chatImport.id, sourceChannelId } },
          data: {
            messagesImported: inChannel.length,
            newestMessageAt: new Date(
              Math.max(...Array.map(inChannel, ({ message }) => message.createdAt)),
            ),
          },
        });
      },
    ),
  );
  await prisma.chatImport.update({
    where: { id: chatImport.id },
    data: {
      messagesImported: { increment: specs.length },
      threadsImported: {
        increment: Array.filter(specs, ({ kind }) => kind === "threadParent").length,
      },
      repliesImported: {
        increment: Array.filter(specs, ({ kind }) => kind === "threadReply").length,
      },
    },
  });

  return {
    messages,
    threads: Array.filter(specs, ({ kind }) => kind === "threadParent"),
    reply: Option.getOrUndefined(reply),
    totalRows: specs.length,
  };
};

const IMPORT_DETAIL = {
  groups: { include: { team: true, channels: true }, orderBy: { position: "asc" as const } },
  channels: { orderBy: { name: "asc" as const } },
  people: { include: { contact: true } },
  exportParts: { orderBy: { createdAt: "asc" as const } },
  private: true,
};

export const readDiscordImport = (orgId: string) =>
  prisma.chatImport.findFirstOrThrow({
    where: { organizationId: orgId, provider: "discord" },
    orderBy: { createdAt: "desc" },
    include: IMPORT_DETAIL,
  });

export const readDiscordArchive = (importId: string) =>
  prisma.chatArchiveMessage.findMany({
    where: { importId },
    orderBy: [{ createdAt: "asc" }, { sourceMessageId: "asc" }],
    include: { files: true },
  });

export interface ReadWorkspaceMembershipOptions {
  orgId: string;
  userId: string;
}

export const readWorkspaceMembership = ({ orgId, userId }: ReadWorkspaceMembershipOptions) =>
  prisma.member.findFirst({
    where: { organizationId: orgId, userId },
    select: { id: true, teamMember: { select: { teamId: true } } },
  });

export interface SeedDiscordJoinerOptions {
  email: string;
  discordUserId: string;
  firstName?: string;
  lastName?: string;
}

export const seedDiscordJoiner = async ({
  email,
  discordUserId,
  firstName = "Discord",
  lastName = "Joiner",
}: SeedDiscordJoinerOptions) => {
  const joiner = await createTestUserWithoutWorkspace({ email, firstName, lastName });

  await prisma.account.create({
    data: {
      id: createId(),
      accountId: discordUserId,
      providerId: DISCORD_PROVIDER_ID,
      userId: joiner.userId,
    },
  });

  return { ...joiner, discordUserId };
};

export interface SignInMemberWithDiscordOptions {
  browser: Browser;
  apiRequest: APIRequest;
  organizationId: string;
  discordUserId: string;
}

export const signInMemberWithDiscord = async ({
  browser,
  apiRequest,
  organizationId,
  discordUserId,
}: SignInMemberWithDiscordOptions) => {
  const user = await seedDiscordJoiner({
    email: `e2e-discord-member-${shortId()}@reintersect.com`,
    discordUserId,
  });
  const member = await addMemberToOrganization({ userId: user.userId, organizationId });
  const session = await createAuthenticatedSession({ apiRequest, email: user.email });
  const context = await browser.newContext({
    ...DESKTOP_CONTEXT_OPTIONS,
    storageState: session.storageState,
  });

  return {
    user,
    memberId: member.id,
    page: await context.newPage(),
    cleanup: async () => {
      await context.close();
      await signOutAuthenticatedSession(session.requestContext);
      await user.deleteUser();
    },
  };
};

export interface SeedImportedPostOptions {
  importId: string;
  sourceUserId: string;
  circle: Pick<TestCircle, "id" | "slug">;
}

export const seedImportedPost = async ({
  importId,
  sourceUserId,
  circle,
}: SeedImportedPostOptions) => {
  const person = await prisma.chatImportPerson.findUniqueOrThrow({
    where: { importId_sourceUserId: { importId, sourceUserId } },
  });
  const actor = await prisma.actor.create({
    data: { id: createId(), kind: "imported", displayName: person.displayName },
  });

  await prisma.chatImportPerson.update({ where: { id: person.id }, data: { actorId: actor.id } });

  const post = await createPost({ authorMemberId: actor.id, circle });

  return {
    postId: post.id,
    cleanup: async () => {
      await post.deletePost();
      await prisma.actor.deleteMany({ where: { id: actor.id } });
    },
  };
};

export const readPostAuthorId = async (postId: string) => {
  const post = await prisma.teamMessageBoardPost.findUniqueOrThrow({
    where: { id: postId },
    select: { authorId: true },
  });

  return post.authorId;
};

export interface OverrideDiscordInstallOptions {
  page: Page;
  permissions?: string;
  error?: string;
}

export const overrideNextDiscordInstall = ({
  page,
  permissions,
  error,
}: OverrideDiscordInstallOptions) => {
  const origin = fakeDiscordOrigin();
  const overrides = Array.getSomes([
    Option.map(
      Option.fromNullable(permissions),
      (value) => [FAKE_DISCORD_INSTALL_OVERRIDES.permissions, value] as const,
    ),
    Option.map(
      Option.fromNullable(error),
      (value) => [FAKE_DISCORD_INSTALL_OVERRIDES.error, value] as const,
    ),
  ]);

  return page.route(
    (url) => url.origin === origin && url.pathname === "/oauth2/authorize",
    (route) => {
      const url = new URL(route.request().url());
      const query = new URLSearchParams([
        ...url.searchParams,
        ...Array.map(overrides, ([key, value]) => [key, value]),
      ]);

      return route.fulfill({
        status: 302,
        headers: { location: `${url.origin}${url.pathname}?${query}` },
      });
    },
    { times: 1 },
  );
};
