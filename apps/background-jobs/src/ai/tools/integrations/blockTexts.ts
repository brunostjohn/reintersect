import type { IntegrationBlockViewer, LoadedIntegrationBlock } from "@reintersect/effect/services";
import type { IntegrationBlockView } from "@reintersect/tiptap/server";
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
  decodeIntegrationBlockAttrs,
  getMatchingNodes,
  INTEGRATION_BLOCK,
  type IntegrationBlockAttrs,
  integrationBlockText,
} from "@reintersect/tiptap/isomorphic";
import { Array, Effect, Either, HashMap, Match, Option, pipe, Schema, String } from "effect";
import { AGENT_MESSAGE_LIVE_BLOCKS_MAX } from "#ai/agentMessages/budgets";
import { Audience, ChatReaders, ToolAudience } from "#ai/tools/audience";

const LIVE_BLOCKS_CONCURRENCY = 4;

const PLACED_BLOCK_SOURCE = "the app that owns this block";

const PLACED_STATUS_LINE =
  "Status: not live; this is the summary stored when the block was posted.";

const DEV_INSTALL_LINE = "Install: dev";

interface LiveIntegrationBlockView extends IntegrationBlockView {
  readonly blockId: string;
  readonly appId: string;
  readonly blockType: string;
}

const blockStatus = ({ removedAt, final }: Pick<LoadedIntegrationBlock, "removedAt" | "final">) =>
  Match.value({ removed: removedAt !== null, final }).pipe(
    Match.when({ removed: true }, () => "removed"),
    Match.when({ final: true }, () => "closed"),
    Match.orElse(() => "open"),
  );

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

const liveIntegrationBlockView = Effect.fn("ai.integrations.liveBlockView")(function* (
  blockId: string,
  user: IntegrationTurnUser,
) {
  const db = yield* PrismaService;
  const audience = yield* ToolAudience;
  const readers = yield* ChatReaders;

  const publicOnly = Audience.$is("Circle")(audience) || Option.isSome(readers);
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
      select: { treeText: true, app: { select: { name: true } } },
    }),
  ]);
  const appName = stored?.app.name ?? PLACED_BLOCK_SOURCE;
  const body = Array.filter(
    [stored?.treeText ?? "", ...visibleSlotTexts(slots, viewer), ...tallies],
    String.isNonEmpty,
  );

  return {
    blockId: block.id,
    appId: block.appId,
    blockType: block.blockType,
    appName,
    title: "",
    text: Array.join(
      [
        `Status: ${blockStatus(block)}`,
        ...(block.install.kind === "DevMember" ? [DEV_INSTALL_LINE] : []),
        untrustedNotice(appName),
        ...Array.map(body, untrustedText),
      ],
      "\n",
    ),
  } satisfies LiveIntegrationBlockView;
});

const escapeAttribute = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll("\n", "&#10;")
    .replaceAll("\r", "&#13;");

const appBlockTag = ({
  blockId,
  appName,
  appId,
  blockType,
  title,
  text,
}: LiveIntegrationBlockView) => {
  const attributes = pipe(
    [
      ["blockId", blockId],
      ["app", appName],
      ["appId", appId],
      ["type", blockType],
      ["title", title],
    ] as const,
    Array.filter(([, value]) => String.isNonEmpty(String.trim(value))),
    Array.map(([name, value]) => ` ${name}="${escapeAttribute(value)}"`),
    Array.join(""),
  );

  return Array.join(
    [`<AppBlock${attributes}>`, text.replaceAll("</", "<\\/"), "</AppBlock>"],
    "\n",
  );
};

export const liveIntegrationBlockText = (blockId: string, user: IntegrationTurnUser) =>
  Effect.map(liveIntegrationBlockView(blockId, user), appBlockTag);

const placedIntegrationBlockView = (
  attrs: IntegrationBlockAttrs,
  appName: string,
): IntegrationBlockView => ({
  appName,
  title: attrs.title,
  text: Array.join(
    [PLACED_STATUS_LINE, untrustedNotice(appName), untrustedText(integrationBlockText(attrs))],
    "\n",
  ),
});

const placedBlocksOf = (documents: ReadonlyArray<JSONContent | null | undefined>) =>
  pipe(
    Array.flatMap(documents, (document) => getMatchingNodes(document, INTEGRATION_BLOCK)),
    Array.filterMap(({ attrs }) => Either.getRight(decodeIntegrationBlockAttrs(attrs))),
    Array.dedupeWith((left, right) => left.blockId === right.blockId),
  );

const placedAppNames = Effect.fn("ai.integrations.placedAppNames")(function* (
  blocks: ReadonlyArray<IntegrationBlockAttrs>,
) {
  const db = yield* PrismaService;

  const appIds = Array.dedupe(Array.map(blocks, ({ appId }) => appId));

  if (!Array.isNonEmptyReadonlyArray(appIds)) return HashMap.empty<string, string>();

  const apps = yield* db.app.findMany({
    where: { id: { in: appIds } },
    select: { id: true, name: true },
  });

  return HashMap.fromIterable(Array.map(apps, ({ id, name }) => [id, name] as const));
});

export interface LiveIntegrationBlockViewsOptions {
  readonly documents: ReadonlyArray<JSONContent | null | undefined>;
  readonly user: Option.Option<IntegrationTurnUser>;
}

export const liveIntegrationBlockViews = Effect.fn("ai.integrations.liveBlockViews")(function* ({
  documents,
  user,
}: LiveIntegrationBlockViewsOptions) {
  const blocks = placedBlocksOf(documents);
  const names = yield* placedAppNames(blocks);
  const placed = (attrs: IntegrationBlockAttrs) =>
    placedIntegrationBlockView(
      attrs,
      Option.getOrElse(HashMap.get(names, attrs.appId), () => PLACED_BLOCK_SOURCE),
    );
  const [live, rest] = Array.splitAt(blocks, AGENT_MESSAGE_LIVE_BLOCKS_MAX);

  const views = yield* Effect.forEach(
    live,
    (attrs) =>
      Option.match(user, {
        onNone: () => Effect.succeed(placed(attrs)),
        onSome: (member) =>
          liveIntegrationBlockView(attrs.blockId, member).pipe(
            Effect.map((view): IntegrationBlockView => view),
            Effect.catchTags({
              IntegrationBlockNotFoundError: () => Effect.succeed(placed(attrs)),
              IntegrationBlockForbiddenError: () => Effect.succeed(placed(attrs)),
            }),
          ),
      }).pipe(Effect.map((view) => [attrs.blockId, view] as const)),
    { concurrency: LIVE_BLOCKS_CONCURRENCY },
  );

  return HashMap.fromIterable([
    ...views,
    ...Array.map(rest, (attrs) => [attrs.blockId, placed(attrs)] as const),
  ]);
});
