import { describe, expect, it } from "@effect/vitest";
import { ReintersectAppManifestSchema } from "@reintersect/api/apps";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
} from "@reintersect/database";
import { decodeStoredTree, relinkBlockTallies } from "@reintersect/effect/services";
import { PosthogTest } from "@reintersect/effect/test";
import { InvalidArgumentException, NotAllowedException } from "@reintersect/zero/effect/errors";
import { Array, Effect, Equal, Exit, Schema } from "effect";
import { AUSTIN_CTX, BRUNO_CTX, FABIA_CTX, runMutator } from "#__test__/index";
import {
  BLOCK_TYPE,
  BlocksTestLayer,
  blocksManifest,
  placedBlock,
} from "#apps/blocks/testFixtures";
import { integrationBlockServerMutators } from "#mutations/server/integrationBlock";

type Ctx = typeof FABIA_CTX;

const vote = (blockId: string, ctx: Ctx, value: ReadonlyArray<string> | string | null) =>
  runMutator(integrationBlockServerMutators.setViewerValue, {
    args: { blockId, input: "i:vote", value },
    ctx,
  });

const talliesOf = (blockId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.integrationBlockTally.findMany({
      where: { blockId },
      orderBy: { value: "asc" },
      select: { value: true, count: true, voters: true },
    }),
  );

const setVoteAnonymity = Effect.fn("test.setVoteAnonymity")(function* (
  installId: string,
  anonymous: boolean,
) {
  const db = yield* PrismaService;

  const manifest = yield* Schema.encode(ReintersectAppManifestSchema)(blocksManifest());

  yield* db.appInstall.update({
    where: { id: installId },
    data: {
      version: {
        update: {
          manifest: {
            ...manifest,
            blocks: Array.map(manifest.blocks, (block) => ({
              ...block,
              inputs: { vote: { kind: "choice" as const, values: ["go", "no"], anonymous } },
            })),
          },
        },
      },
    },
  });
});

const markVoteAnonymousInTree = Effect.fn("test.markVoteAnonymousInTree")(function* (
  blockId: string,
) {
  const db = yield* PrismaService;

  const { tree } = yield* db.integrationBlock.findUniqueOrThrow({
    where: { id: blockId },
    select: { tree: true },
  });
  const decoded = yield* decodeStoredTree(tree);

  yield* db.integrationBlock.update({
    where: { id: blockId },
    data: {
      tree: {
        ...decoded,
        content: Array.map(decoded.content, (node) =>
          node.type === "uiChoiceGroup"
            ? { ...node, attrs: { ...node.attrs, anonymous: true } }
            : node,
        ),
      },
    },
  });
});

const tallyLocations = (blockId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.integrationBlockTally.findMany({
      where: { blockId },
      select: { value: true, restricted: true, slotId: true },
    }),
  );

const moveVoteIntoAdminsSlot = Effect.fn("test.moveVoteIntoAdminsSlot")(function* (
  blockId: string,
) {
  const db = yield* PrismaService;

  const { tree } = yield* db.integrationBlock.findUniqueOrThrow({
    where: { id: blockId },
    select: { tree: true },
  });
  const original = yield* decodeStoredTree(tree);
  const publicTree = {
    ...original,
    content: [{ type: "uiAudienceSlot", attrs: { slot: "admins" } }],
  };

  yield* db.integrationBlock.update({ where: { id: blockId }, data: { tree: publicTree } });

  const slot = yield* db.integrationBlockAudienceSlot.create({
    data: {
      blockId,
      slot: "admins",
      kind: "Admins",
      tree: original,
      treeText: "Admins vote",
      revision: 0,
    },
    select: { id: true },
  });

  return { original, publicTree, slotId: slot.id };
});

describe("integrationBlock tallies inside audience slots", () => {
  it.effect(
    "links tallies to the slot that holds the input and keeps public tallies public",
    () =>
      Effect.gen(function* () {
        const { blockId: publicBlockId } = yield* placedBlock;

        yield* vote(publicBlockId, FABIA_CTX, ["go"]);

        expect(yield* tallyLocations(publicBlockId)).toEqual([
          { value: "go", restricted: false, slotId: null },
        ]);

        const { blockId } = yield* placedBlock;
        const { slotId } = yield* moveVoteIntoAdminsSlot(blockId);

        yield* vote(blockId, BRUNO_CTX, ["go"]);

        expect(yield* tallyLocations(blockId)).toEqual([{ value: "go", restricted: true, slotId }]);
      }).pipe(Effect.provide(BlocksTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "relinks tallies after a render replaces the slot rows and hides inputs that disappear",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { blockId } = yield* placedBlock;
        const { original, publicTree } = yield* moveVoteIntoAdminsSlot(blockId);

        yield* vote(blockId, BRUNO_CTX, ["go"]);
        yield* db.integrationBlockAudienceSlot.deleteMany({ where: { blockId } });

        const decodedPublicTree = yield* decodeStoredTree(publicTree);
        const replaced = yield* db.integrationBlockAudienceSlot.create({
          data: {
            blockId,
            slot: "admins",
            kind: "Admins",
            tree: original,
            treeText: "Admins vote",
            revision: 1,
          },
          select: { id: true },
        });

        yield* relinkBlockTallies(blockId, decodedPublicTree);

        expect(yield* tallyLocations(blockId)).toEqual([
          { value: "go", restricted: true, slotId: replaced.id },
        ]);

        yield* relinkBlockTallies(blockId, original);

        expect(yield* tallyLocations(blockId)).toEqual([
          { value: "go", restricted: false, slotId: null },
        ]);

        yield* db.integrationBlockAudienceSlot.deleteMany({ where: { blockId } });
        yield* relinkBlockTallies(blockId, { ...original, content: [] });

        expect(yield* tallyLocations(blockId)).toEqual([
          { value: "go", restricted: true, slotId: null },
        ]);
      }).pipe(Effect.provide(BlocksTestLayer)),
    { timeout: 60_000 },
  );
});

describe("integrationBlock.setViewerValue server", () => {
  it.effect(
    "stores own answers and keeps host tallies in step",
    () =>
      Effect.gen(function* () {
        const { blockId } = yield* placedBlock;

        yield* vote(blockId, FABIA_CTX, ["go"]);
        yield* vote(blockId, AUSTIN_CTX, ["go"]);
        yield* vote(blockId, BRUNO_CTX, ["no"]);

        expect(yield* talliesOf(blockId)).toEqual([
          { value: "go", count: 2, voters: [FABIA_MEMBER_ID, AUSTIN_MEMBER_ID] },
          { value: "no", count: 1, voters: [BRUNO_MEMBER_ID] },
        ]);

        yield* vote(blockId, FABIA_CTX, null);
        yield* vote(blockId, BRUNO_CTX, ["go"]);

        expect(yield* talliesOf(blockId)).toEqual([
          { value: "go", count: 2, voters: [AUSTIN_MEMBER_ID, BRUNO_MEMBER_ID] },
        ]);
      }).pipe(Effect.provide(BlocksTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps an anonymous input anonymous after a new version turns anonymity off",
    () =>
      Effect.gen(function* () {
        const { blockId, installId } = yield* placedBlock;

        yield* setVoteAnonymity(installId, true);
        yield* vote(blockId, FABIA_CTX, ["go"]);
        yield* setVoteAnonymity(installId, false);
        yield* vote(blockId, AUSTIN_CTX, ["go"]);
        yield* vote(blockId, BRUNO_CTX, ["no"]);

        expect(yield* talliesOf(blockId)).toEqual([
          { value: "go", count: 2, voters: [] },
          { value: "no", count: 1, voters: [] },
        ]);
      }).pipe(Effect.provide(BlocksTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps voters out of tallies when only the rendered input is anonymous",
    () =>
      Effect.gen(function* () {
        const posthog = yield* PosthogTest;

        const { blockId } = yield* placedBlock;

        yield* markVoteAnonymousInTree(blockId);
        yield* vote(blockId, FABIA_CTX, ["go"]);
        yield* vote(blockId, AUSTIN_CTX, ["go"]);
        yield* vote(blockId, FABIA_CTX, null);

        const events = (yield* posthog.getCapturedEvents).filter(
          ({ event }) => event === "integration_block_value_set",
        );

        expect(yield* talliesOf(blockId)).toEqual([{ value: "go", count: 1, voters: [] }]);
        expect(events.map(({ properties }) => properties)).toEqual([
          expect.objectContaining({ anonymous: true, cleared: false }),
          expect.objectContaining({ anonymous: true, cleared: false }),
          expect.objectContaining({ anonymous: true, cleared: true }),
        ]);
      }).pipe(Effect.provide(BlocksTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "rejects answers the block does not offer",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { blockId } = yield* placedBlock;
        const invalidChoice = new InvalidArgumentException({
          message: "That answer isn't one of the options",
          argumentName: "value",
        });

        expect(
          Equal.equals(
            yield* vote(blockId, FABIA_CTX, ["maybe"]).pipe(Effect.exit),
            Exit.fail(invalidChoice),
          ),
        ).toBe(true);
        expect(
          Equal.equals(
            yield* vote(blockId, FABIA_CTX, ["go", "no"]).pipe(Effect.exit),
            Exit.fail(invalidChoice),
          ),
        ).toBe(true);
        expect(
          Equal.equals(
            yield* vote(blockId, FABIA_CTX, "go").pipe(Effect.exit),
            Exit.fail(invalidChoice),
          ),
        ).toBe(true);
        expect(
          Equal.equals(
            yield* runMutator(integrationBlockServerMutators.setViewerValue, {
              args: { blockId, input: "i:missing", value: ["go"] },
              ctx: FABIA_CTX,
            }).pipe(Effect.exit),
            Exit.fail(
              new InvalidArgumentException({
                message: "This block no longer asks for that",
                argumentName: "input",
              }),
            ),
          ),
        ).toBe(true);
        expect(yield* db.integrationBlockViewerValue.count({ where: { blockId } })).toBe(0);
      }).pipe(Effect.provide(BlocksTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "refuses blocks whose app is no longer installed",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { blockId, installId } = yield* placedBlock;

        yield* db.appInstall.update({ where: { id: installId }, data: { status: "Revoked" } });

        expect(
          Equal.equals(
            yield* vote(blockId, FABIA_CTX, ["go"]).pipe(Effect.exit),
            Exit.fail(
              new NotAllowedException({ message: "This app isn't available in this workspace" }),
            ),
          ),
        ).toBe(true);
      }).pipe(Effect.provide(BlocksTestLayer)),
    { timeout: 60_000 },
  );
});

describe("integrationBlock.setViewerValue analytics", () => {
  it.effect(
    "captures one event per committed change and none for rejected, repeated or empty clears",
    () =>
      Effect.gen(function* () {
        const posthog = yield* PosthogTest;

        const { appId, blockId } = yield* placedBlock;

        yield* vote(blockId, FABIA_CTX, null);
        yield* vote(blockId, FABIA_CTX, ["go"]);
        yield* vote(blockId, FABIA_CTX, ["go"]);
        yield* vote(blockId, FABIA_CTX, ["maybe"]).pipe(Effect.exit);
        yield* vote(blockId, FABIA_CTX, ["no"]);
        yield* vote(blockId, FABIA_CTX, null);
        yield* vote(blockId, FABIA_CTX, null);

        const events = (yield* posthog.getCapturedEvents).filter(
          ({ event }) => event === "integration_block_value_set",
        );
        const committed = {
          app_id: appId,
          block_id: blockId,
          block_type: BLOCK_TYPE,
          install_kind: "workspace",
          input_kind: "choice",
          anonymous: false,
        };

        expect(events.map(({ distinctId }) => distinctId)).toEqual([
          FABIA_CTX.userId,
          FABIA_CTX.userId,
          FABIA_CTX.userId,
        ]);
        expect(events.map(({ properties }) => properties)).toEqual([
          expect.objectContaining({ ...committed, cleared: false, selected_count: 1 }),
          expect.objectContaining({ ...committed, cleared: false, selected_count: 1 }),
          expect.objectContaining({ ...committed, cleared: true, selected_count: 0 }),
        ]);
        expect(JSON.stringify(events)).not.toMatch(/"(go|no|maybe|i:vote)"/);
      }).pipe(Effect.provide(BlocksTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "reports anonymous inputs as anonymous",
    () =>
      Effect.gen(function* () {
        const posthog = yield* PosthogTest;

        const { blockId, installId } = yield* placedBlock;

        yield* setVoteAnonymity(installId, true);
        yield* vote(blockId, AUSTIN_CTX, ["go"]);

        const events = (yield* posthog.getCapturedEvents).filter(
          ({ event }) => event === "integration_block_value_set",
        );

        expect(events.map(({ properties }) => properties)).toEqual([
          expect.objectContaining({ anonymous: true, selected_count: 1 }),
        ]);
      }).pipe(Effect.provide(BlocksTestLayer)),
    { timeout: 60_000 },
  );
});

describe("integrationBlock.reopen server", () => {
  it.effect(
    "reopens a final block for its creator and marks it for a fresh render",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { blockId } = yield* placedBlock;

        yield* db.integrationBlock.update({ where: { id: blockId }, data: { final: true } });
        yield* runMutator(integrationBlockServerMutators.reopen, {
          args: { blockId },
          ctx: FABIA_CTX,
        });

        const reopened = yield* db.integrationBlock.findUniqueOrThrow({ where: { id: blockId } });

        expect(reopened.final).toBe(false);
        expect(reopened.staleAfter).not.toBeNull();
      }).pipe(Effect.provide(BlocksTestLayer)),
    { timeout: 60_000 },
  );
});
