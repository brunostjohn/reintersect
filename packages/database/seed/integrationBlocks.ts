import { bumpLatestStreamEntryId } from "@reintersect/database/circleChat/prisma";
import { PrismaService } from "@reintersect/database/effect";
import { textDocument } from "@reintersect/database/loadtestContent";
import { deterministicUlid } from "@reintersect/database/ulid";
import { Array, Clock, Effect, Record } from "effect";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_RE_MEMBER_ID,
  FABIA_MEMBER_ID,
  REINTERSECT_ORG_ID,
} from "./ids";
import {
  BLOCKS_PLAYGROUND_APP_ID,
  BLOCKS_PLAYGROUND_APP_NAME,
  BLOCKS_PLAYGROUND_INSTALL_ID,
  BLOCKS_PLAYGROUND_MANIFEST,
  BLOCKS_PLAYGROUND_SLUG,
  BLOCKS_PLAYGROUND_TEAM_ID,
  BLOCKS_PLAYGROUND_VERSION_ID,
  blockDocument,
  blockFixtures,
  blocksPlaygroundId,
} from "./integrationBlockFixtures";

type BlockFixture = ReturnType<typeof blockFixtures>[number];

const MEMBER_IDS = [BRUNO_MEMBER_ID, BRUNO_RE_MEMBER_ID, FABIA_MEMBER_ID, AUSTIN_MEMBER_ID];

const APP_MENTION = {
  type: "mention",
  attrs: {
    id: BLOCKS_PLAYGROUND_INSTALL_ID,
    text: BLOCKS_PLAYGROUND_APP_NAME,
    itemType: "app",
    emoji: null,
    contextLabel: null,
  },
};

const seedApp = Effect.fn("seed.integrationBlocks.app")(function* (now: Date) {
  const db = yield* PrismaService;

  yield* db.app.upsert({
    where: { id: BLOCKS_PLAYGROUND_APP_ID },
    update: { name: BLOCKS_PLAYGROUND_APP_NAME, archivedAt: null, endpointUrl: null },
    create: {
      id: BLOCKS_PLAYGROUND_APP_ID,
      slug: BLOCKS_PLAYGROUND_SLUG,
      name: BLOCKS_PLAYGROUND_APP_NAME,
      description: "Local Block UI examples for the mobile and web hosts.",
      organizationId: REINTERSECT_ORG_ID,
      ownerMemberId: BRUNO_MEMBER_ID,
      clientId: "rac_blocks_playground",
    },
  });
  yield* db.appVersion.upsert({
    where: { id: BLOCKS_PLAYGROUND_VERSION_ID },
    update: { manifest: BLOCKS_PLAYGROUND_MANIFEST, status: "Published" },
    create: {
      id: BLOCKS_PLAYGROUND_VERSION_ID,
      appId: BLOCKS_PLAYGROUND_APP_ID,
      number: 1,
      manifest: BLOCKS_PLAYGROUND_MANIFEST,
      manifestHash: "blocks-playground-v1",
      accessDigest: "blocks-playground",
      status: "Published",
      createdVia: "Member",
      createdByMemberId: BRUNO_MEMBER_ID,
      publishedAt: now,
    },
  });
  yield* db.appInstall.upsert({
    where: { id: BLOCKS_PLAYGROUND_INSTALL_ID },
    update: { status: "Active", versionId: BLOCKS_PLAYGROUND_VERSION_ID, revokedAt: null },
    create: {
      id: BLOCKS_PLAYGROUND_INSTALL_ID,
      appId: BLOCKS_PLAYGROUND_APP_ID,
      organizationId: REINTERSECT_ORG_ID,
      kind: "Workspace",
      versionId: BLOCKS_PLAYGROUND_VERSION_ID,
      installedByMemberId: BRUNO_MEMBER_ID,
      scopes: ["blocks:write"],
    },
  });
});

const seedCircle = Effect.fn("seed.integrationBlocks.circle")(function* (now: Date) {
  const db = yield* PrismaService;

  yield* db.team.upsert({
    where: { id: BLOCKS_PLAYGROUND_TEAM_ID },
    update: {},
    create: {
      id: BLOCKS_PLAYGROUND_TEAM_ID,
      name: "Blocks playground",
      emoji: "🧩",
      slug: BLOCKS_PLAYGROUND_SLUG,
      description: "App blocks to vote in, act on, copy from and reopen.",
      orgId: REINTERSECT_ORG_ID,
      visibility: "private",
      createdAt: now,
      head: { create: { createdAt: now } },
    },
  });
  yield* Effect.forEach(
    MEMBER_IDS,
    (memberId, index) =>
      db.teamMember.upsert({
        where: { teamId_memberId: { teamId: BLOCKS_PLAYGROUND_TEAM_ID, memberId } },
        update: {},
        create: {
          id: blocksPlaygroundId("member", String(index)),
          teamId: BLOCKS_PLAYGROUND_TEAM_ID,
          memberId,
          role: memberId === BRUNO_MEMBER_ID ? "owner" : "member",
          readState: { create: {} },
        },
      }),
    { discard: true },
  );
});

const postContent = (fixture: BlockFixture, blockId: string, withMention: boolean) => ({
  type: "doc",
  content: [
    ...(withMention
      ? [{ type: "paragraph", content: [APP_MENTION, { type: "text", text: " posted this." }] }]
      : []),
    ...textDocument(fixture.instructions).content,
    {
      type: "integrationBlock",
      attrs: {
        blockId,
        appId: BLOCKS_PLAYGROUND_APP_ID,
        blockType: fixture.blockType,
        title: fixture.title,
        summary: fixture.summary,
      },
    },
  ],
});

const talliesOf = (blockId: string, fixture: BlockFixture) =>
  Array.map(
    Record.values(Array.groupBy(fixture.votes, ({ input, value }) => `${input}\u0000${value}`)),
    (votes) => ({
      blockId,
      input: votes[0].input,
      value: votes[0].value,
      count: votes.length,
      voters: Array.map(votes, ({ memberId }) => memberId),
    }),
  );

type BlockHost = "post" | "chat";

interface SeedBlockOptions {
  readonly fixture: BlockFixture;
  readonly index: number;
  readonly now: number;
  readonly host: BlockHost;
}

interface SeedHostOptions {
  readonly fixture: BlockFixture;
  readonly blockId: string;
  readonly createdAt: Date;
  readonly withMention: boolean;
}

const seedPostHost = Effect.fn("seed.integrationBlocks.postHost")(function* ({
  fixture,
  blockId,
  createdAt,
  withMention,
}: SeedHostOptions) {
  const db = yield* PrismaService;

  const postId = blocksPlaygroundId("post", fixture.key);
  const post = {
    title: textDocument(fixture.postTitle),
    content: postContent(fixture, blockId, withMention),
  };

  yield* db.teamMessageBoardPost.upsert({
    where: { id: postId },
    update: post,
    create: {
      ...post,
      id: postId,
      teamId: BLOCKS_PLAYGROUND_TEAM_ID,
      authorId: BRUNO_MEMBER_ID,
      seeded: true,
      createdAt,
    },
  });

  return { id: postId, postId, commentId: null };
});

const seedChatHost = Effect.fn("seed.integrationBlocks.chatHost")(function* ({
  fixture,
  blockId,
  createdAt,
}: SeedHostOptions) {
  const db = yield* PrismaService;

  const messageId = blocksPlaygroundId("message", fixture.key);
  const entryId = deterministicUlid(createdAt.getTime(), messageId);
  const content = postContent(fixture, blockId, false);

  yield* db.teamMessageBoardPostComment.upsert({
    where: { id: messageId },
    update: { content, postId: null, filing: "pending" },
    create: {
      id: messageId,
      content,
      teamId: BLOCKS_PLAYGROUND_TEAM_ID,
      postId: null,
      filing: "pending",
      authorId: BRUNO_MEMBER_ID,
      internal: false,
      createdAt,
    },
  });
  yield* db.circleStreamEntry.createMany({
    data: [
      { id: entryId, teamId: BLOCKS_PLAYGROUND_TEAM_ID, kind: "message", messageId, createdAt },
    ],
    skipDuplicates: true,
  });
  yield* bumpLatestStreamEntryId({ teamId: BLOCKS_PLAYGROUND_TEAM_ID, entryId });

  return { id: messageId, postId: null, commentId: messageId };
});

const resetBlockChildren = Effect.fn("seed.integrationBlocks.resetChildren")(function* (
  blockId: string,
) {
  const db = yield* PrismaService;

  yield* db.integrationBlockActionRef.deleteMany({ where: { blockId } });
  yield* db.integrationBlockAudienceSlot.deleteMany({ where: { blockId } });
  yield* db.integrationBlockViewerValue.deleteMany({ where: { blockId } });
  yield* db.integrationBlockTally.deleteMany({ where: { blockId } });
});

const seedBlock = Effect.fn("seed.integrationBlocks.block")(function* ({
  fixture,
  index,
  now,
  host,
}: SeedBlockOptions) {
  const db = yield* PrismaService;

  const blockId = blocksPlaygroundId(host === "post" ? "block" : "chatblock", fixture.key);
  const createdAt = new Date(now - index * 60_000);
  const block = {
    tree: fixture.tree,
    treeText: fixture.summary,
    summary: fixture.summary,
    revision: 0,
    final: fixture.final,
    reopenable: true,
    staleAfter: null,
    removedAt: null,
    renderedAt: createdAt,
  };

  const hostOptions = { fixture, blockId, createdAt, withMention: index === 0 };
  const seeded = yield* host === "post" ? seedPostHost(hostOptions) : seedChatHost(hostOptions);

  yield* db.integrationBlock.upsert({
    where: { id: blockId },
    update: block,
    create: {
      ...block,
      id: blockId,
      appId: BLOCKS_PLAYGROUND_APP_ID,
      installId: BLOCKS_PLAYGROUND_INSTALL_ID,
      organizationId: REINTERSECT_ORG_ID,
      teamId: BLOCKS_PLAYGROUND_TEAM_ID,
      postId: seeded.postId,
      commentId: seeded.commentId,
      blockType: fixture.blockType,
      catalogVersion: 1,
      createdByMemberId: BRUNO_MEMBER_ID,
      insertSource: "Slash",
      createdAt,
    },
  });
  yield* db.integrationBlockData.upsert({
    where: { blockId },
    update: { props: {}, state: {}, stateVersion: 0 },
    create: { blockId, props: {}, state: {} },
  });
  yield* resetBlockChildren(blockId);
  yield* db.integrationBlockActionRef.createMany({
    data: Array.map(Record.toEntries(fixture.actions), ([ref, name]) => ({
      blockId,
      revision: 0,
      ref,
      name,
      args: {},
    })),
  });
  yield* Effect.forEach(
    fixture.creatorSlots,
    (content, slotIndex) =>
      db.integrationBlockAudienceSlot.create({
        data: {
          id: blocksPlaygroundId(
            host === "post" ? "slot" : "chatslot",
            `${fixture.key}${slotIndex}`,
          ),
          blockId,
          slot: `slot_${slotIndex}`,
          kind: "Creator",
          creatorMemberId: BRUNO_MEMBER_ID,
          tree: blockDocument(fixture.summary, content),
          treeText: fixture.summary,
          revision: 0,
        },
      }),
    { discard: true },
  );
  yield* db.integrationBlockViewerValue.createMany({
    data: Array.map(fixture.votes, ({ input, memberId, value }) => ({
      blockId,
      memberId,
      input,
      value: [value],
      updatedAt: createdAt,
    })),
  });
  yield* db.integrationBlockTally.createMany({ data: talliesOf(blockId, fixture) });

  return { id: seeded.id, title: fixture.postTitle, blockId };
});

export const seedIntegrationBlocksPlayground = Effect.gen(function* () {
  const db = yield* PrismaService;
  const now = yield* Clock.currentTimeMillis;

  yield* db.member
    .findMany({ where: { id: { in: MEMBER_IDS }, organizationId: REINTERSECT_ORG_ID } })
    .pipe(
      Effect.filterOrDieMessage(
        (members) => members.length === MEMBER_IDS.length,
        "The normal local seed members must exist before seeding app blocks",
      ),
    );
  yield* seedApp(new Date(now));
  yield* seedCircle(new Date(now));

  const fixtures = blockFixtures(now);
  const posts = yield* Effect.forEach(fixtures, (fixture, index) =>
    seedBlock({ fixture, index, now, host: "post" }),
  );
  const chatMessages = yield* Effect.forEach(Array.take(fixtures, 1), (fixture) =>
    seedBlock({ fixture, index: 0, now, host: "chat" }),
  );

  return {
    teamId: BLOCKS_PLAYGROUND_TEAM_ID,
    slug: BLOCKS_PLAYGROUND_SLUG,
    appId: BLOCKS_PLAYGROUND_APP_ID,
    installId: BLOCKS_PLAYGROUND_INSTALL_ID,
    posts,
    chatMessages,
  };
});
