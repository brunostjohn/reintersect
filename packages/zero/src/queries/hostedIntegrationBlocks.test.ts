import type { IntegrationBlockAudienceKind } from "@reintersect/database/zero";
import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { deterministicUlid } from "@reintersect/database/ulid";
import { Array, Effect } from "effect";
import {
  AUSTIN_CTX,
  BRUNO_CTX,
  createAllDbsLayer,
  FABIA_CTX,
  runZQL,
  seedIntegrationBlock,
  validParagraphContent,
} from "#__test__/index";
import { circleChatQueries } from "#queries/circleChat";
import { personQueries } from "#queries/people";

type Ctx = typeof BRUNO_CTX;

const SENT_AT = Date.UTC(2026, 9, 15, 9, 0);

interface SeedSlotOptions {
  readonly blockId: string;
  readonly slot: string;
  readonly kind: IntegrationBlockAudienceKind;
  readonly creatorMemberId?: string;
  readonly memberIds?: ReadonlyArray<string>;
}

const seedSlot = Effect.fn("test.seedHostedSlot")(function* ({
  blockId,
  slot,
  kind,
  creatorMemberId,
  memberIds = [],
}: SeedSlotOptions) {
  const db = yield* PrismaService;

  return yield* db.integrationBlockAudienceSlot.create({
    data: {
      blockId,
      slot,
      kind,
      creatorMemberId,
      tree: { type: "uiBlock", attrs: { catalog: 1, summary: slot }, content: [] },
      treeText: slot,
      revision: 0,
      members: { create: memberIds.map((memberId) => ({ memberId })) },
    },
  });
});

const seedViewerData = Effect.fn("test.seedHostedViewerData")(function* (blockId: string) {
  const db = yield* PrismaService;

  const creatorSlot = yield* seedSlot({
    blockId,
    slot: "creator",
    kind: "Creator",
    creatorMemberId: BRUNO_MEMBER_ID,
  });

  yield* seedSlot({ blockId, slot: "fabia", kind: "Members", memberIds: [FABIA_MEMBER_ID] });
  yield* db.integrationBlockViewerValue.createMany({
    data: [
      { blockId, memberId: BRUNO_MEMBER_ID, input: "vote", value: ["yes"] },
      { blockId, memberId: FABIA_MEMBER_ID, input: "vote", value: ["no"] },
    ],
  });
  yield* db.integrationBlockTally.createMany({
    data: [
      { blockId, input: "vote", value: "yes", count: 1, voters: [BRUNO_MEMBER_ID] },
      {
        blockId,
        input: "plan",
        value: "secret",
        count: 1,
        voters: [BRUNO_MEMBER_ID],
        restricted: true,
        slotId: creatorSlot.id,
      },
    ],
  });
});

const seedChatMessage = Effect.fn("test.seedHostedChatMessage")(function* (label: string) {
  const db = yield* PrismaService;
  const messageId = `hosted-${label}`;
  const entryId = deterministicUlid(SENT_AT, label);

  yield* db.teamMessageBoardPostComment.create({
    data: {
      id: messageId,
      teamId: ALL_HANDS_TEAM_ID,
      filing: "pending",
      authorId: BRUNO_MEMBER_ID,
      content: validParagraphContent,
    },
  });
  yield* db.circleStreamEntry.create({
    data: { id: entryId, teamId: ALL_HANDS_TEAM_ID, kind: "message", messageId },
  });

  return { messageId, entryId };
});

const streamBlocks = (ctx: Ctx, entryId: string) =>
  runZQL(
    circleChatQueries.streamEntry.fn({ args: { teamId: ALL_HANDS_TEAM_ID, key: entryId }, ctx }),
  ).pipe(Effect.map((entry) => entry?.message?.integrationBlocks ?? []));

interface HostedBlockRow {
  readonly id: string;
  readonly viewerValues: ReadonlyArray<{ readonly memberId: string }>;
  readonly tallies: ReadonlyArray<{ readonly value: string }>;
  readonly audienceSlots: ReadonlyArray<{ readonly slot: string }>;
}

const viewerShape = (blocks: ReadonlyArray<HostedBlockRow>) => ({
  ids: Array.map(blocks, ({ id }) => id),
  values: Array.flatMap(blocks, ({ viewerValues }) =>
    Array.map(viewerValues, (row) => row.memberId),
  ),
  tallies: Array.flatMap(blocks, ({ tallies }) => Array.map(tallies, ({ value }) => value)),
  slots: Array.flatMap(blocks, ({ audienceSlots }) => Array.map(audienceSlots, ({ slot }) => slot)),
});

describe("hosted integration blocks", () => {
  it.effect(
    "load a chat message's live blocks with only what the viewer may see",
    () =>
      Effect.gen(function* () {
        const { messageId, entryId } = yield* seedChatMessage("viewer");
        const blockId = yield* seedIntegrationBlock({
          commentId: messageId,
          teamId: ALL_HANDS_TEAM_ID,
        });

        yield* seedIntegrationBlock({
          commentId: messageId,
          teamId: ALL_HANDS_TEAM_ID,
          removedAt: new Date(SENT_AT),
        });
        yield* seedIntegrationBlock({ commentId: messageId, teamId: BRUNO_TEAM_ID });
        yield* seedViewerData(blockId);

        expect(viewerShape(yield* streamBlocks(BRUNO_CTX, entryId))).toStrictEqual({
          ids: [blockId],
          values: [BRUNO_MEMBER_ID],
          tallies: ["secret", "yes"],
          slots: ["creator"],
        });
        expect(viewerShape(yield* streamBlocks(FABIA_CTX, entryId))).toStrictEqual({
          ids: [blockId],
          values: [FABIA_MEMBER_ID],
          tallies: ["yes"],
          slots: ["fabia"],
        });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "let circle and workspace admins through an admins slot and its tallies, and nobody else",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { messageId, entryId } = yield* seedChatMessage("admins");
        const blockId = yield* seedIntegrationBlock({
          commentId: messageId,
          teamId: ALL_HANDS_TEAM_ID,
        });
        const adminsSlot = yield* seedSlot({ blockId, slot: "admins", kind: "Admins" });

        yield* db.integrationBlockTally.create({
          data: {
            blockId,
            input: "rollback",
            value: "now",
            count: 1,
            voters: [BRUNO_MEMBER_ID],
            restricted: true,
            slotId: adminsSlot.id,
          },
        });

        const admin = { ids: [blockId], values: [], tallies: ["now"], slots: ["admins"] };

        expect(viewerShape(yield* streamBlocks(BRUNO_CTX, entryId))).toStrictEqual(admin);
        expect(viewerShape(yield* streamBlocks(AUSTIN_CTX, entryId))).toStrictEqual(admin);
        expect(viewerShape(yield* streamBlocks(FABIA_CTX, entryId))).toStrictEqual({
          ids: [blockId],
          values: [],
          tallies: [],
          slots: [],
        });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "never hand a block to a caller from another workspace, or carry another workspace's block",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { messageId, entryId } = yield* seedChatMessage("workspaces");
        const blockId = yield* seedIntegrationBlock({
          commentId: messageId,
          teamId: ALL_HANDS_TEAM_ID,
        });
        const foreignId = yield* seedIntegrationBlock({
          commentId: messageId,
          teamId: ALL_HANDS_TEAM_ID,
        });
        const sandboxMember = yield* db.member.findFirstOrThrow({
          where: { organizationId: SANDBOX_ORG_ID, userId: BRUNO_USER_ID },
          select: { id: true },
        });

        yield* db.integrationBlock.update({
          where: { id: foreignId },
          data: { organizationId: SANDBOX_ORG_ID },
        });

        const sandboxCtx = {
          memberId: sandboxMember.id,
          orgId: SANDBOX_ORG_ID,
          userId: BRUNO_USER_ID,
        };

        expect(viewerShape(yield* streamBlocks(BRUNO_CTX, entryId)).ids).toStrictEqual([blockId]);
        expect(yield* streamBlocks(sandboxCtx, entryId)).toStrictEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "load a DM's blocks for its two people with each one's own values",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const message = yield* db.memberChatMessage.create({
          data: {
            fromMemberId: BRUNO_MEMBER_ID,
            toMemberId: AUSTIN_MEMBER_ID,
            content: validParagraphContent,
          },
        });
        const blockId = yield* seedIntegrationBlock({ messageId: message.id });

        yield* db.integrationBlockViewerValue.createMany({
          data: [
            { blockId, memberId: BRUNO_MEMBER_ID, input: "vote", value: ["yes"] },
            { blockId, memberId: AUSTIN_MEMBER_ID, input: "vote", value: ["no"] },
          ],
        });

        const dmBlocks = (ctx: Ctx, personId: string) =>
          runZQL(
            personQueries.oneSingularMessage.fn({ args: { id: message.id, personId }, ctx }),
          ).pipe(Effect.map((row) => row?.integrationBlocks ?? []));

        const bruno = yield* dmBlocks(BRUNO_CTX, AUSTIN_MEMBER_ID);
        const austin = yield* dmBlocks(AUSTIN_CTX, BRUNO_MEMBER_ID);

        expect(viewerShape(bruno)).toMatchObject({ ids: [blockId], values: [BRUNO_MEMBER_ID] });
        expect(viewerShape(austin)).toMatchObject({ ids: [blockId], values: [AUSTIN_MEMBER_ID] });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});
