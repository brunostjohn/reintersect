import type {
  AgentBlockHost,
  IntegrationBlockTree,
  IntegrationBlockTreeNode,
  PreparedIntegrationBlockRender,
} from "./types";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, HashSet, Option } from "effect";
import { ensureSystemAppInstall } from "#services/apps/registry/systemApp";
import { currentDate } from "./clock";
import { IntegrationBlockRenderInvalidError } from "./errors";
import { prepareBlockRender } from "./render";
import { createBlockRow } from "./store";

const INTERACTIVE_NODES = HashSet.make(
  "uiActions",
  "uiButton",
  "uiMenu",
  "uiMenuItem",
  "uiForm",
  "uiChoiceGroup",
  "uiChoice",
  "uiSelect",
  "uiToggle",
  "uiTextInput",
  "uiDateTimePicker",
);

const nodeTypes = (node: IntegrationBlockTreeNode): ReadonlyArray<string> => [
  node.type,
  ...Array.flatMap(node.content ?? [], nodeTypes),
];

const displayOnlyIssue = ({ tree, slots }: PreparedIntegrationBlockRender) =>
  Option.orElse(
    Option.map(
      Array.findFirst(Array.flatMap(tree.content, nodeTypes), (type) =>
        HashSet.has(INTERACTIVE_NODES, type),
      ),
      (type) => `Agent blocks are display-only, so they can't hold ${type}`,
    ),
    () =>
      Option.liftPredicate("Agent blocks are shown to everyone, so they can't hold audiences", () =>
        Array.isNonEmptyReadonlyArray(slots),
      ),
  );

export interface InsertAgentBlockOptions {
  readonly organizationId: string;
  readonly blockId: string;
  readonly blockType: string;
  readonly tree: IntegrationBlockTree;
  readonly summary: string;
  readonly title: string;
  readonly host: AgentBlockHost;
  readonly creatorMemberId: Option.Option<string>;
}

export const insertAgentBlock = Effect.fn("integrationBlocks.insertAgent")(function* ({
  organizationId,
  blockId,
  blockType,
  tree,
  summary,
  title,
  host,
  creatorMemberId,
}: InsertAgentBlockOptions) {
  const db = yield* PrismaService;

  const prepared = yield* prepareBlockRender({
    blockId,
    organizationId,
    definition: {
      type: blockType,
      title,
      insertable: false,
      reopenable: false,
      inputs: {},
      actions: [],
    },
    rendered: { tree: { ...tree, attrs: { ...tree.attrs, summary } }, actions: {} },
    creatorMemberId,
    assetOwnerMemberId: Option.none(),
  });

  yield* Option.match(displayOnlyIssue(prepared), {
    onNone: () => Effect.void,
    onSome: (message) =>
      Effect.fail(
        new IntegrationBlockRenderInvalidError({ reason: "invalidContent", path: [], message }),
      ),
  });

  const now = yield* currentDate;
  const install = yield* db.$transaction(
    Effect.gen(function* () {
      const systemInstall = yield* ensureSystemAppInstall(organizationId);

      yield* createBlockRow({
        id: blockId,
        install: systemInstall,
        blockType,
        teamId: host.circleId,
        props: {},
        state: {},
        prepared,
        reopenable: false,
        staleAfter: Option.none(),
        createdByMemberId: creatorMemberId,
        insertSource: "Agent",
        now,
      });

      return systemInstall;
    }),
  );

  yield* Effect.annotateCurrentSpan({
    "integration_block.id": blockId,
    "integration_block.type": blockType,
  });

  return {
    id: blockId,
    appId: install.appId,
    installId: install.id,
    blockType,
    title,
    summary: prepared.summary,
  };
});
