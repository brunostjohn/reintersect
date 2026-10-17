import { Headers } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { insertIntegrationBlock } from "@reintersect/effect/services";
import { PosthogTest } from "@reintersect/effect/test";
import {
  documentNode,
  getIntegrationBlocks,
  makeIntegrationBlockNode,
  textDocument,
} from "@reintersect/tiptap/isomorphic";
import { NotAllowedException } from "@reintersect/zero/effect/errors";
import { Effect, Equal, Exit, Option, Ref } from "effect";
import { BRUNO_CTX, FABIA_CTX, runMutator } from "#__test__/index";
import { actingAs, MEMBER } from "#apps/registry/testFixtures";
import { commentServerMutators } from "#mutations/server/comment";
import { messageServerMutators } from "#mutations/server/message";
import { postServerMutators } from "#mutations/server/post";
import {
  BLOCK_TYPE,
  BlocksTestLayer,
  FakeApp,
  insertHandler,
  placedBlock,
  postWithBlock,
  seedBlocksApp,
} from "./testFixtures";

const prepareUnplacedBlock = (
  installId: string,
  creatorMemberId: Option.Option<string>,
  teamId: string | null = null,
) =>
  insertIntegrationBlock({
    organizationId: REINTERSECT_ORG_ID,
    installId,
    blockType: BLOCK_TYPE,
    props: { question: "Ship it?" },
    teamId,
    target: {},
    creatorMemberId,
    insertSource: "Agent",
    requireInsertable: true,
  });

const seedDevInstall = Effect.fn("test.seedDevInstall")(function* (appId: string) {
  const db = yield* PrismaService;

  const version = yield* db.appVersion.findFirstOrThrow({ where: { appId }, select: { id: true } });

  return yield* db.appInstall.create({
    data: {
      appId,
      versionId: version.id,
      kind: "DevMember",
      organizationId: REINTERSECT_ORG_ID,
      memberId: BRUNO_MEMBER_ID,
      installedByMemberId: BRUNO_MEMBER_ID,
      scopes: ["blocks:write"],
    },
    select: { id: true },
  });
});

const CANT_PLACE = new NotAllowedException({ message: "This block can't be copied here" });

const insertedEvents = Effect.flatMap(
  PosthogTest,
  ({ getCapturedEvents }) => getCapturedEvents,
).pipe(
  Effect.map((events) => events.filter(({ event }) => event === "integration_block_inserted")),
);

const atomFor = (blockId: string, appId: string) =>
  makeIntegrationBlockNode({
    blockId,
    appId,
    blockType: BLOCK_TYPE,
    title: "Go or no go",
    summary: "Ship it? open",
  });

interface PreparedBlock {
  readonly id: string;
  readonly appId: string;
  readonly blockType: string;
  readonly title: string;
  readonly summary: string;
}

const attrsOf = ({ id, appId, blockType, title, summary }: PreparedBlock) => ({
  blockId: id,
  appId,
  blockType,
  title,
  summary,
});

interface PostIntoOptions {
  readonly ctx: typeof FABIA_CTX;
  readonly teamSlug: string;
  readonly block: PreparedBlock;
}

const postInto = ({ ctx, teamSlug, block }: PostIntoOptions) => {
  const now = Date.now();

  return runMutator(postServerMutators.create, {
    args: {
      id: `blocks-test-${createId().slice(0, 8)}`,
      title: textDocument("Blocks test"),
      content: documentNode([makeIntegrationBlockNode(attrsOf(block))]),
      teamSlug,
      createdAt: now,
      eventId: createUlid(now),
    },
    ctx,
  });
};

const seedDeveloperBlock = Effect.gen(function* () {
  const { appId } = yield* seedBlocksApp();
  const devInstall = yield* seedDevInstall(appId);
  const prepared = yield* prepareUnplacedBlock(
    devInstall.id,
    Option.some(BRUNO_MEMBER_ID),
    ALL_HANDS_TEAM_ID,
  );

  yield* postInto({ ctx: BRUNO_CTX, teamSlug: "all-hands", block: prepared });

  return { devInstallId: devInstall.id, prepared };
});

const directMessageWith = (toMemberId: string, block: PreparedBlock) =>
  runMutator(messageServerMutators.create, {
    args: {
      id: createId(),
      content: documentNode([makeIntegrationBlockNode(attrsOf(block))]),
      toMemberId,
      createdAt: Date.now(),
      conversationId: createId(),
      reverseConversationId: createId(),
    },
    ctx: FABIA_CTX,
  });

const replyWith = (postId: string, ...blockIds: ReadonlyArray<[string, string]>) => {
  const id = createId();
  const now = Date.now();

  return runMutator(commentServerMutators.create, {
    args: {
      id,
      postId,
      content: documentNode(blockIds.map(([blockId, appId]) => atomFor(blockId, appId))),
      createdAt: now,
      eventId: createUlid(now),
      threadSubscriberId: createId(),
      postSubscriberId: createId(),
    },
    ctx: FABIA_CTX,
  }).pipe(Effect.as(id));
};

describe("integration block host sync", () => {
  it.effect(
    "clones a pasted block into the reply with fresh state and keeps the original in place",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const fake = yield* FakeApp;

        const { appId, postId, blockId } = yield* placedBlock;
        const replyId = yield* replyWith(postId, [blockId, appId], [blockId, appId]);
        const reply = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
          where: { id: replyId },
        });
        const atoms = getIntegrationBlocks(reply.content as never);
        const clones = yield* db.integrationBlock.findMany({
          where: { commentId: replyId },
          include: { data: true },
        });
        const original = yield* db.integrationBlock.findUniqueOrThrow({ where: { id: blockId } });
        const lifecycle = yield* db.appDelivery.findMany({
          where: { appId, type: "block.created" },
          orderBy: { createdAt: "asc" },
        });

        expect(atoms).toHaveLength(2);
        expect(atoms.every((atom) => atom.blockId !== blockId)).toBe(true);
        expect(clones.map(({ id }) => id).sort()).toEqual(
          atoms.map(({ blockId: id }) => id).sort(),
        );
        expect(clones[0]).toMatchObject({
          postId,
          commentId: replyId,
          createdByMemberId: FABIA_MEMBER_ID,
          revision: 1,
          summary: "Ship it? open",
        });
        expect(clones[0]?.data).toMatchObject({
          props: { question: "Ship it?" },
          state: { status: "open" },
        });
        expect(original).toMatchObject({ postId, commentId: null, removedAt: null });
        expect(
          (yield* Ref.get(fake.calls)).filter(({ type }) => type === "block.insert"),
        ).toHaveLength(3);
        expect(lifecycle.map(({ payload }) => (payload as { origin: string }).origin)).toEqual([
          "insert",
          "clone",
          "clone",
        ]);
        expect(
          (yield* insertedEvents).filter(({ properties }) => properties?.source === "clone"),
        ).toEqual(
          atoms.map(({ blockId: id }) =>
            expect.objectContaining({
              distinctId: FABIA_CTX.userId,
              properties: expect.objectContaining({
                app_id: appId,
                block_id: id,
                block_type: BLOCK_TYPE,
                install_kind: "workspace",
                source: "clone",
                cloned_from_source: "slash",
                host: "reply",
              }),
            }),
          ),
        );
      }).pipe(Effect.provide(BlocksTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "rejects ids that do not resolve to a block the member can reach",
    () =>
      Effect.gen(function* () {
        const { appId, postId } = yield* placedBlock;

        const rejected = yield* replyWith(postId, [createId(), appId]).pipe(Effect.exit);

        expect(
          Equal.equals(
            rejected,
            Exit.fail(new NotAllowedException({ message: "This block can't be copied here" })),
          ),
        ).toBe(true);
      }).pipe(Effect.provide(BlocksTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "marks blocks removed from their post and tells the app",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { appId, postId, blockId } = yield* placedBlock;

        yield* runMutator(postServerMutators.edit, {
          args: { id: postId, title: textDocument("Blocks test"), content: textDocument("Gone") },
          ctx: FABIA_CTX,
        });

        const removed = yield* db.integrationBlock.findUniqueOrThrow({ where: { id: blockId } });
        const lifecycle = yield* db.appDelivery.findMany({
          where: { appId, type: "block.removed" },
        });

        expect(removed.removedAt).not.toBeNull();
        expect(lifecycle).toHaveLength(1);
        expect(lifecycle[0]?.payload).toMatchObject({ block: { id: blockId, type: BLOCK_TYPE } });
      }).pipe(Effect.provide(BlocksTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "claims a block inserted for a direct message when the message is sent",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { installId } = yield* seedBlocksApp();
        const insert = yield* insertHandler.pipe(Effect.provide(actingAs(MEMBER)));
        const inserted = yield* insert(
          {
            installId,
            blockType: BLOCK_TYPE,
            props: { question: "Lunch?" },
            target: { kind: "message", memberId: AUSTIN_MEMBER_ID },
          },
          Headers.empty,
        );
        const messageId = createId();

        yield* runMutator(messageServerMutators.create, {
          args: {
            id: messageId,
            content: documentNode([makeIntegrationBlockNode(inserted.attrs)]),
            toMemberId: AUSTIN_MEMBER_ID,
            createdAt: Date.now(),
            conversationId: createId(),
            reverseConversationId: createId(),
          },
          ctx: FABIA_CTX,
        });

        expect(
          yield* db.integrationBlock.findUniqueOrThrow({ where: { id: inserted.attrs.blockId } }),
        ).toMatchObject({ messageId, teamId: null, postId: null });
      }).pipe(Effect.provide(BlocksTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "places a block the agent prepared without a circle as a fresh block in the member's post",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { installId } = yield* seedBlocksApp();
        const prepared = yield* prepareUnplacedBlock(installId, Option.some(FABIA_MEMBER_ID));
        const postId = yield* postWithBlock({
          blockId: prepared.id,
          appId: prepared.appId,
          blockType: prepared.blockType,
          title: prepared.title,
          summary: prepared.summary,
        });
        const placed = yield* db.integrationBlock.findMany({ where: { postId } });
        const original = yield* db.integrationBlock.findUniqueOrThrow({
          where: { id: prepared.id },
        });

        expect(placed).toEqual([
          expect.objectContaining({
            installId,
            teamId: ALL_HANDS_TEAM_ID,
            createdByMemberId: FABIA_MEMBER_ID,
          }),
        ]);
        expect(placed[0]?.id).not.toBe(prepared.id);
        expect(original).toMatchObject({ postId: null, teamId: null, insertSource: "Agent" });
        expect(placed[0]).toMatchObject({ insertSource: "Clone" });
        expect((yield* insertedEvents).map(({ properties }) => properties)).toEqual([
          expect.objectContaining({
            block_id: placed[0]?.id,
            source: "clone",
            cloned_from_source: "agent",
            host: "conversation",
          }),
        ]);
      }).pipe(Effect.provide(BlocksTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "records a block the agent prepared in the circle as an agent insert once the member posts it",
    () =>
      Effect.gen(function* () {
        const { appId, installId } = yield* seedBlocksApp();
        const prepared = yield* prepareUnplacedBlock(
          installId,
          Option.some(FABIA_MEMBER_ID),
          ALL_HANDS_TEAM_ID,
        );

        yield* postWithBlock({
          blockId: prepared.id,
          appId: prepared.appId,
          blockType: prepared.blockType,
          title: prepared.title,
          summary: prepared.summary,
        });

        expect(yield* insertedEvents).toEqual([
          expect.objectContaining({
            distinctId: FABIA_CTX.userId,
            properties: expect.objectContaining({
              app_id: appId,
              block_id: prepared.id,
              block_type: BLOCK_TYPE,
              install_kind: "workspace",
              source: "agent",
              host: "conversation",
            }),
          }),
        ]);
        expect(
          (yield* insertedEvents).some(
            ({ properties }) => properties?.cloned_from_source !== undefined,
          ),
        ).toBe(false);
      }).pipe(Effect.provide(BlocksTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "copies a developer's block only into a circle the developer is an active member of",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { prepared } = yield* seedDeveloperBlock;
        const createdAt = new Date();
        const circle = yield* db.team.create({
          data: {
            name: "Without the developer",
            slug: `without-developer-${createId()}`,
            emoji: "🌱",
            orgId: REINTERSECT_ORG_ID,
            createdAt,
            head: { create: { createdAt } },
            teamMembers: {
              create: [
                { memberId: FABIA_MEMBER_ID, role: "owner" },
                { memberId: BRUNO_MEMBER_ID, role: "member", disabled: true },
              ],
            },
          },
          select: { slug: true },
        });

        const outside = yield* postInto({
          ctx: FABIA_CTX,
          teamSlug: circle.slug,
          block: prepared,
        }).pipe(Effect.exit);
        const inside = yield* postInto({
          ctx: FABIA_CTX,
          teamSlug: "all-hands",
          block: prepared,
        }).pipe(Effect.exit);

        expect(Equal.equals(outside, Exit.fail(CANT_PLACE))).toBe(true);
        expect(Exit.isSuccess(inside)).toBe(true);
      }).pipe(Effect.provide(BlocksTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "copies a developer's block into a direct message only when the developer is in it",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { devInstallId, prepared } = yield* seedDeveloperBlock;

        const withoutDeveloper = yield* directMessageWith(AUSTIN_MEMBER_ID, prepared).pipe(
          Effect.exit,
        );
        const withDeveloper = yield* directMessageWith(BRUNO_MEMBER_ID, prepared).pipe(Effect.exit);
        const inMessages = yield* db.integrationBlock.count({
          where: { installId: devInstallId, messageId: { not: null } },
        });

        expect(Equal.equals(withoutDeveloper, Exit.fail(CANT_PLACE))).toBe(true);
        expect(Exit.isSuccess(withDeveloper)).toBe(true);
        expect(inMessages).toBe(1);
      }).pipe(Effect.provide(BlocksTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "never lets a member place a pending block the app inserted without a creator",
    () =>
      Effect.gen(function* () {
        const { installId } = yield* seedBlocksApp();
        const prepared = yield* prepareUnplacedBlock(installId, Option.none(), ALL_HANDS_TEAM_ID);

        const placed = yield* postWithBlock(attrsOf(prepared)).pipe(Effect.exit);

        expect(Equal.equals(placed, Exit.fail(CANT_PLACE))).toBe(true);
      }).pipe(Effect.provide(BlocksTestLayer)),
    { timeout: 60_000 },
  );
});
