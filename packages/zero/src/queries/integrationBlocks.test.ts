import type { IntegrationBlockAudienceKind, TeamRole } from "@reintersect/database/zero";
import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_RE_MEMBER_ID,
  BRUNO_RE_USER_ID,
  BRUNO_TEAM_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { validateBlockUiDocument } from "@reintersect/tiptap/isomorphic/blockUi";
import { Effect } from "effect";
import {
  AUSTIN_CTX,
  BRUNO_CTX,
  createAllDbsLayer,
  FABIA_CTX,
  runZQL,
  seedIntegrationBlock,
  seedPost,
  validParagraphContent,
} from "#__test__/index";
import { integrationBlockQueries } from "#queries/integrationBlocks";

const OUTSIDER_CTX = {
  memberId: BRUNO_RE_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_RE_USER_ID,
};

type Ctx = typeof BRUNO_CTX;

const blockFor = (blockId: string, ctx: Ctx) =>
  runZQL(integrationBlockQueries.byId.fn({ args: { blockId }, ctx }));

const slotsFor = (blockId: string, ctx: Ctx) =>
  blockFor(blockId, ctx).pipe(
    Effect.map((block) => block?.audienceSlots.map(({ slot }) => slot) ?? []),
  );

interface SeedSlotOptions {
  readonly blockId: string;
  readonly slot: string;
  readonly kind: IntegrationBlockAudienceKind;
  readonly creatorMemberId?: string;
  readonly memberIds?: ReadonlyArray<string>;
}

const seedSlot = Effect.fn("test.seedAudienceSlot")(function* ({
  blockId,
  slot,
  kind,
  creatorMemberId,
  memberIds = [],
}: SeedSlotOptions) {
  const db = yield* PrismaService;

  yield* db.integrationBlockAudienceSlot.create({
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

const setCircleRole = Effect.fn("test.setCircleRole")(function* (memberId: string, role: TeamRole) {
  const db = yield* PrismaService;

  yield* db.teamMember.updateMany({
    where: { teamId: ALL_HANDS_TEAM_ID, memberId },
    data: { role },
  });
});

describe("integrationBlocks.byId", () => {
  it.effect(
    "shows a post block to members of its circle and nobody else",
    () =>
      Effect.gen(function* () {
        const allHandsPostId = yield* seedPost({ teamId: ALL_HANDS_TEAM_ID });
        const privatePostId = yield* seedPost({ teamId: BRUNO_TEAM_ID });
        const shared = yield* seedIntegrationBlock({
          postId: allHandsPostId,
          teamId: ALL_HANDS_TEAM_ID,
        });
        const hidden = yield* seedIntegrationBlock({
          postId: privatePostId,
          teamId: BRUNO_TEAM_ID,
        });

        expect((yield* blockFor(shared, FABIA_CTX))?.id).toBe(shared);
        expect((yield* blockFor(shared, AUSTIN_CTX))?.app?.name).toBe("Deploy board");
        expect(yield* blockFor(shared, OUTSIDER_CTX)).toBeUndefined();
        expect((yield* blockFor(hidden, BRUNO_CTX))?.id).toBe(hidden);
        expect(yield* blockFor(hidden, FABIA_CTX)).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "shows a reply block to the conversation's circle and a DM block to its two people",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const comment = yield* db.teamMessageBoardPostComment.create({
          data: {
            postId: ALL_HANDS_DISCUSSION_POST_ID,
            authorId: FABIA_MEMBER_ID,
            content: validParagraphContent,
          },
        });
        const message = yield* db.memberChatMessage.create({
          data: {
            fromMemberId: BRUNO_MEMBER_ID,
            toMemberId: AUSTIN_MEMBER_ID,
            content: validParagraphContent,
          },
        });
        const replyBlock = yield* seedIntegrationBlock({
          postId: ALL_HANDS_DISCUSSION_POST_ID,
          commentId: comment.id,
          teamId: ALL_HANDS_TEAM_ID,
        });
        const dmBlock = yield* seedIntegrationBlock({ messageId: message.id });

        expect((yield* blockFor(replyBlock, FABIA_CTX))?.id).toBe(replyBlock);
        expect(yield* blockFor(replyBlock, OUTSIDER_CTX)).toBeUndefined();
        expect((yield* blockFor(dmBlock, BRUNO_CTX))?.id).toBe(dmBlock);
        expect((yield* blockFor(dmBlock, AUSTIN_CTX))?.id).toBe(dmBlock);
        expect(yield* blockFor(dmBlock, FABIA_CTX)).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "shows a block in an unfiled chat message to the members of its circle",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const shared = yield* db.teamMessageBoardPostComment.create({
          data: {
            teamId: ALL_HANDS_TEAM_ID,
            authorId: FABIA_MEMBER_ID,
            content: validParagraphContent,
          },
        });
        const privateMessage = yield* db.teamMessageBoardPostComment.create({
          data: {
            teamId: BRUNO_TEAM_ID,
            authorId: BRUNO_MEMBER_ID,
            content: validParagraphContent,
          },
        });
        const chatBlock = yield* seedIntegrationBlock({
          commentId: shared.id,
          teamId: ALL_HANDS_TEAM_ID,
        });
        const hidden = yield* seedIntegrationBlock({
          commentId: privateMessage.id,
          teamId: BRUNO_TEAM_ID,
        });
        const pending = yield* seedIntegrationBlock({ teamId: ALL_HANDS_TEAM_ID });

        expect((yield* blockFor(chatBlock, AUSTIN_CTX))?.id).toBe(chatBlock);
        expect((yield* blockFor(chatBlock, BRUNO_CTX))?.id).toBe(chatBlock);
        expect(yield* blockFor(chatBlock, OUTSIDER_CTX)).toBeUndefined();
        expect((yield* blockFor(hidden, BRUNO_CTX))?.id).toBe(hidden);
        expect(yield* blockFor(hidden, FABIA_CTX)).toBeUndefined();
        expect(yield* blockFor(pending, FABIA_CTX)).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "shows a block in a private answer only to the member who ran the command",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const blockId = yield* seedIntegrationBlock({});
        const { appId, installId } = yield* db.integrationBlock.findUniqueOrThrow({
          where: { id: blockId },
          select: { appId: true, installId: true },
        });
        const invocation = yield* db.appInvocation.create({
          data: {
            kind: "Command",
            name: "deploy",
            appId,
            installId,
            organizationId: REINTERSECT_ORG_ID,
            invokerMemberId: FABIA_MEMBER_ID,
            teamId: ALL_HANDS_TEAM_ID,
          },
        });

        yield* db.integrationBlock.update({
          where: { id: blockId },
          data: { invocationId: invocation.id },
        });

        expect((yield* blockFor(blockId, FABIA_CTX))?.id).toBe(blockId);
        expect(yield* blockFor(blockId, AUSTIN_CTX)).toBeUndefined();
        expect(yield* blockFor(blockId, BRUNO_CTX)).toBeUndefined();
        expect(yield* blockFor(blockId, OUTSIDER_CTX)).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("integrationBlocks install kind", () => {
  it.effect(
    "tells viewers which blocks come from a developer's test install and whose",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const postId = yield* seedPost({ teamId: ALL_HANDS_TEAM_ID });
        const workspaceBlock = yield* seedIntegrationBlock({ postId, teamId: ALL_HANDS_TEAM_ID });
        const devBlock = yield* seedIntegrationBlock({ postId, teamId: ALL_HANDS_TEAM_ID });
        const { installId } = yield* db.integrationBlock.findUniqueOrThrow({
          where: { id: devBlock },
          select: { installId: true },
        });

        yield* db.appInstall.update({
          where: { id: installId },
          data: { kind: "DevMember", memberId: BRUNO_MEMBER_ID },
        });

        const workspace = yield* blockFor(workspaceBlock, FABIA_CTX);
        const dev = yield* blockFor(devBlock, FABIA_CTX);

        expect(workspace?.install?.kind).toBe("Workspace");
        expect({ kind: dev?.install?.kind, memberId: dev?.install?.memberId }).toEqual({
          kind: "DevMember",
          memberId: BRUNO_MEMBER_ID,
        });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("integrationBlocks audience slots", () => {
  it.effect(
    "returns only the slots each viewer passes",
    () =>
      Effect.gen(function* () {
        const postId = yield* seedPost({ teamId: ALL_HANDS_TEAM_ID });
        const blockId = yield* seedIntegrationBlock({ postId, teamId: ALL_HANDS_TEAM_ID });

        yield* seedSlot({
          blockId,
          slot: "a-creator",
          kind: "Creator",
          creatorMemberId: BRUNO_MEMBER_ID,
        });
        yield* seedSlot({
          blockId,
          slot: "b-members",
          kind: "Members",
          memberIds: [FABIA_MEMBER_ID],
        });
        yield* seedSlot({ blockId, slot: "c-admins", kind: "Admins" });
        yield* seedSlot({
          blockId,
          slot: "d-austin",
          kind: "Members",
          memberIds: [AUSTIN_MEMBER_ID],
        });

        expect(yield* slotsFor(blockId, BRUNO_CTX)).toStrictEqual(["a-creator", "c-admins"]);
        expect(yield* slotsFor(blockId, FABIA_CTX)).toStrictEqual(["b-members"]);
        expect(yield* slotsFor(blockId, AUSTIN_CTX)).toStrictEqual(["c-admins", "d-austin"]);
        expect(yield* slotsFor(blockId, OUTSIDER_CTX)).toStrictEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "lets circle admins and workspace admins through the admins slot",
    () =>
      Effect.gen(function* () {
        const postId = yield* seedPost({ teamId: ALL_HANDS_TEAM_ID });
        const blockId = yield* seedIntegrationBlock({ postId, teamId: ALL_HANDS_TEAM_ID });

        yield* seedSlot({ blockId, slot: "admins", kind: "Admins" });
        yield* setCircleRole(AUSTIN_MEMBER_ID, "member");
        yield* setCircleRole(FABIA_MEMBER_ID, "admin");

        expect(yield* slotsFor(blockId, AUSTIN_CTX)).toStrictEqual(["admins"]);
        expect(yield* slotsFor(blockId, FABIA_CTX)).toStrictEqual(["admins"]);

        yield* setCircleRole(FABIA_MEMBER_ID, "member");

        expect(yield* slotsFor(blockId, FABIA_CTX)).toStrictEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect("never meets a slot inside another slot, because nested audiences are refused", () =>
    Effect.gen(function* () {
      const refused = yield* validateBlockUiDocument({
        type: "uiBlock",
        attrs: { catalog: 1, summary: "Admin notes with an on-call line" },
        content: [
          {
            type: "uiSection",
            attrs: { audience: { kind: "roles", roles: ["admin"] } },
            content: [
              {
                type: "uiStack",
                attrs: { audience: { kind: "members", memberIds: [FABIA_MEMBER_ID] } },
                content: [{ type: "uiText", content: [{ type: "text", text: "On call" }] }],
              },
            ],
          },
        ],
      }).pipe(Effect.flip);

      expect(refused.issues.map(({ path }) => path)).toStrictEqual([
        ["content", 0, "content", 0, "attrs", "audience"],
      ]);
    }),
  );
});

describe("integrationBlocks viewer values and tallies", () => {
  it.effect(
    "returns the caller's own values and the block's tallies to circle members only",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const postId = yield* seedPost({ teamId: ALL_HANDS_TEAM_ID });
        const blockId = yield* seedIntegrationBlock({ postId, teamId: ALL_HANDS_TEAM_ID });

        yield* db.integrationBlockViewerValue.createMany({
          data: [
            { blockId, memberId: BRUNO_MEMBER_ID, input: "vote", value: ["yes"] },
            { blockId, memberId: FABIA_MEMBER_ID, input: "vote", value: ["no"] },
          ],
        });
        yield* db.integrationBlockTally.createMany({
          data: [
            { blockId, input: "vote", value: "yes", count: 1, voters: [BRUNO_MEMBER_ID] },
            { blockId, input: "vote", value: "no", count: 1, voters: [FABIA_MEMBER_ID] },
          ],
        });

        const brunoValues = yield* runZQL(
          integrationBlockQueries.viewerValues.fn({ args: { blockId }, ctx: BRUNO_CTX }),
        );
        const outsiderValues = yield* runZQL(
          integrationBlockQueries.viewerValues.fn({ args: { blockId }, ctx: OUTSIDER_CTX }),
        );
        const austinTallies = yield* runZQL(
          integrationBlockQueries.tallies.fn({ args: { blockId }, ctx: AUSTIN_CTX }),
        );
        const outsiderTallies = yield* runZQL(
          integrationBlockQueries.tallies.fn({ args: { blockId }, ctx: OUTSIDER_CTX }),
        );

        expect(brunoValues.map(({ memberId, value }) => ({ memberId, value }))).toStrictEqual([
          { memberId: BRUNO_MEMBER_ID, value: ["yes"] },
        ]);
        expect(outsiderValues).toStrictEqual([]);
        expect(austinTallies.map(({ value, count }) => ({ value, count }))).toStrictEqual([
          { value: "no", count: 1 },
          { value: "yes", count: 1 },
        ]);
        expect(outsiderTallies).toStrictEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "hides tallies of inputs inside audience slots the caller does not pass",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const postId = yield* seedPost({ teamId: ALL_HANDS_TEAM_ID });
        const blockId = yield* seedIntegrationBlock({ postId, teamId: ALL_HANDS_TEAM_ID });

        yield* seedSlot({ blockId, slot: "admins", kind: "Admins" });
        yield* setCircleRole(AUSTIN_MEMBER_ID, "member");
        yield* setCircleRole(FABIA_MEMBER_ID, "member");

        const slot = yield* db.integrationBlockAudienceSlot.findUniqueOrThrow({
          where: { blockId_slot: { blockId, slot: "admins" } },
          select: { id: true },
        });

        yield* db.integrationBlockTally.createMany({
          data: [
            { blockId, input: "i:team", value: "yes", count: 3, voters: [] },
            {
              blockId,
              input: "i:approve",
              value: "yes",
              count: 1,
              voters: [AUSTIN_MEMBER_ID],
              restricted: true,
              slotId: slot.id,
            },
            { blockId, input: "i:gone", value: "yes", count: 1, voters: [], restricted: true },
          ],
        });

        const inputsFor = (ctx: Ctx) =>
          runZQL(integrationBlockQueries.tallies.fn({ args: { blockId }, ctx })).pipe(
            Effect.map((rows) => rows.map(({ input }) => input)),
          );

        expect(yield* inputsFor(FABIA_CTX)).toStrictEqual(["i:team"]);
        expect(yield* inputsFor(AUSTIN_CTX)).toStrictEqual(["i:approve", "i:team"]);
        expect(yield* inputsFor(OUTSIDER_CTX)).toStrictEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});
