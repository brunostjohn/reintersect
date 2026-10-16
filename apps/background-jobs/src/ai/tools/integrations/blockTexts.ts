import type { IntegrationBlockViewer, LoadedIntegrationBlock } from "@reintersect/effect/services";
import type { JSONContent } from "@tiptap/core";
import type { IntegrationTurnUser } from "./types";
import { PrismaService } from "@reintersect/database";
import {
  authorizeIntegrationBlock,
  IntegrationBlockTreeSchema,
  loadIntegrationBlock,
  locateInTree,
  passesSlot,
  treeHasInput,
} from "@reintersect/effect/services";
import { untrustedNotice, untrustedText } from "@reintersect/effect/utils";
import {
  getIntegrationBlocks,
  type IntegrationBlockAttrs,
  integrationBlockText,
} from "@reintersect/tiptap/isomorphic";
import { Array, Effect, HashMap, Match, Option, pipe, Schema, String } from "effect";
import { Audience, ToolAudience } from "#ai/tools/audience";

const LIVE_BLOCKS_LIMIT = 20;

const LIVE_BLOCKS_CONCURRENCY = 4;

const PLACED_BLOCK_SOURCE = "the app that owns this block";

const blockStatus = ({ removedAt, final }: Pick<LoadedIntegrationBlock, "removedAt" | "final">) =>
  Match.value({ removed: removedAt !== null, final }).pipe(
    Match.when({ removed: true }, () => "removed"),
    Match.when({ final: true }, () => "closed"),
    Match.orElse(() => "open"),
  );

const devInstallAttr = ({ install }: Pick<LoadedIntegrationBlock, "install">) =>
  install.kind === "DevMember" ? ' install="dev"' : "";

const blockSlots = Effect.fn("ai.integrations.blockSlots")(function* (blockId: string) {
  const db = yield* PrismaService;

  const rows = yield* db.integrationBlockAudienceSlot.findMany({
    where: { blockId },
    orderBy: { slot: "asc" },
    select: {
      slot: true,
      kind: true,
      creatorMemberId: true,
      tree: true,
      treeText: true,
      members: { select: { memberId: true } },
    },
  });

  return Array.filterMap(rows, ({ tree, members, ...slot }) =>
    Option.map(Schema.decodeUnknownOption(IntegrationBlockTreeSchema)(tree), (decoded) => ({
      ...slot,
      tree: decoded,
      memberIds: Array.map(members, ({ memberId }) => memberId),
    })),
  );
});

type BlockSlot = Effect.Effect.Success<ReturnType<typeof blockSlots>>[number];

const visibleSlotTexts = (slots: ReadonlyArray<BlockSlot>, viewer: IntegrationBlockViewer) =>
  pipe(
    slots,
    Array.filter((slot) => passesSlot(slot, viewer)),
    Array.map(({ treeText }) => treeText),
    Array.filter(String.isNonEmpty),
  );

interface TallyLinesOptions {
  readonly block: LoadedIntegrationBlock;
  readonly slots: ReadonlyArray<BlockSlot>;
  readonly viewer: IntegrationBlockViewer;
  readonly publicOnly: boolean;
}

const tallyLines = Effect.fn("ai.integrations.tallyLines")(function* ({
  block,
  slots,
  viewer,
  publicOnly,
}: TallyLinesOptions) {
  const db = yield* PrismaService;

  const tallyRows = yield* db.integrationBlockTally.findMany({
    where: { blockId: block.id, count: { gt: 0 }, ...(publicOnly ? { restricted: false } : {}) },
    orderBy: [{ input: "asc" }, { count: "desc" }],
    select: { input: true, value: true, count: true },
  });
  const publicTree = Schema.decodeUnknownOption(IntegrationBlockTreeSchema)(block.tree);
  const tallies = Array.filter(tallyRows, ({ input }) =>
    Option.exists(
      Option.flatMap(publicTree, (tree) => locateInTree(tree, slots, treeHasInput(input))),
      (location) => Array.every(location, (slot) => passesSlot(slot, viewer)),
    ),
  );

  return Array.match(tallies, {
    onEmpty: () => Array.empty<string>(),
    onNonEmpty: (rows) => [
      "Responses so far:",
      ...Array.map(rows, ({ input, value, count }) => `- ${input} ${value}: ${count}`),
    ],
  });
});

export const liveIntegrationBlockText = Effect.fn("ai.integrations.liveBlockText")(function* (
  blockId: string,
  user: IntegrationTurnUser,
) {
  const db = yield* PrismaService;
  const audience = yield* ToolAudience;

  const publicOnly = Audience.$is("Circle")(audience);
  const block = yield* loadIntegrationBlock(blockId);
  const viewer = yield* authorizeIntegrationBlock(block, user);
  const slots = yield* Effect.if(publicOnly, {
    onTrue: () => Effect.succeed(Array.empty<BlockSlot>()),
    onFalse: () => blockSlots(block.id),
  });
  const [tallies, stored] = yield* Effect.all([
    tallyLines({ block, slots, viewer, publicOnly }),
    db.integrationBlock.findUnique({
      where: { id: block.id },
      select: { treeText: true, app: { select: { slug: true, name: true } } },
    }),
  ]);
  const open = `<IntegrationBlock blockId="${block.id}" app="${stored?.app.slug ?? block.appId}" type="${block.blockType}" status="${blockStatus(block)}"${devInstallAttr(block)}>`;
  const body = Array.filter(
    [stored?.treeText ?? "", ...visibleSlotTexts(slots, viewer), ...tallies],
    String.isNonEmpty,
  );

  return Array.join(
    [
      open,
      untrustedNotice(stored?.app.name ?? PLACED_BLOCK_SOURCE),
      ...Array.map(body, untrustedText),
      "</IntegrationBlock>",
    ],
    "\n",
  );
});

export interface LiveIntegrationBlockTextsOptions {
  readonly documents: ReadonlyArray<JSONContent | null | undefined>;
  readonly user: IntegrationTurnUser;
}

const placedBlockText = (attrs: IntegrationBlockAttrs) =>
  Array.join(
    [
      `<IntegrationBlock blockId=${JSON.stringify(attrs.blockId)} type="${attrs.blockType}">`,
      untrustedNotice(PLACED_BLOCK_SOURCE),
      untrustedText(integrationBlockText(attrs)),
      "</IntegrationBlock>",
    ],
    "\n",
  );

export const liveIntegrationBlockTexts = Effect.fn("ai.integrations.liveBlockTexts")(function* ({
  documents,
  user,
}: LiveIntegrationBlockTextsOptions) {
  const [live, rest] = Array.splitAt(getIntegrationBlocks(...documents), LIVE_BLOCKS_LIMIT);

  const texts = yield* Effect.forEach(
    live,
    (attrs) =>
      liveIntegrationBlockText(attrs.blockId, user).pipe(
        Effect.catchTags({
          IntegrationBlockNotFoundError: () => Effect.succeed(placedBlockText(attrs)),
          IntegrationBlockForbiddenError: () => Effect.succeed(placedBlockText(attrs)),
        }),
        Effect.map((text) => [attrs.blockId, text] as const),
      ),
    { concurrency: LIVE_BLOCKS_CONCURRENCY },
  );

  return HashMap.fromIterable([
    ...texts,
    ...Array.map(rest, (attrs) => [attrs.blockId, placedBlockText(attrs)] as const),
  ]);
});
