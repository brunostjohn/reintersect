import type { BlockUiDocument, BlockUiNode } from "#isomorphic/blockUi/types.ts";
import type { FuzzRun } from "./run.ts";
import { Array, HashSet, Option, Predicate } from "effect";
import { normalizedLabel } from "#isomorphic/blockUi/attrs/index.ts";
import { BLOCK_UI_LIMITS } from "#isomorphic/blockUi/limits.ts";
import { BLOCK_UI_AUDIENCE_SLOT } from "#isomorphic/blockUi/names.ts";
import { ACTION, SHORT, uniqueLabel } from "./attrsShared.ts";
import { ZONE } from "./tails.ts";

const ZONE_SLOTS = 6;

const stringAttr = (node: BlockUiNode, key: string) =>
  Option.liftPredicate(node.attrs?.[key], Predicate.isString);

const visit = (node: BlockUiNode): ReadonlyArray<BlockUiNode> => [
  node,
  ...Array.flatMap(node.content ?? [], visit),
];

const toggledHandles = (nodes: ReadonlyArray<BlockUiNode>) =>
  HashSet.fromIterable(
    Array.filterMap(nodes, (node) =>
      node.type === "uiButton" && node.attrs?.buttonType === "toggle"
        ? stringAttr(node, "section")
        : Option.none(),
    ),
  );

const isUnreachable = (node: BlockUiNode, toggled: HashSet.HashSet<string>) =>
  node.type === "uiSection" &&
  node.attrs?.collapsed === true &&
  node.attrs.title === undefined &&
  !Option.exists(stringAttr(node, "handle"), (handle) => HashSet.has(toggled, handle));

const rootZoneIndex = (content: ReadonlyArray<BlockUiNode>) =>
  Array.findLastIndex(
    content,
    (node, index) =>
      node.type === ZONE &&
      Array.every(content.slice(index + 1), ({ type }) => type === "uiFooter"),
  );

const hasRoom = (zone: BlockUiNode) => {
  const children = zone.content ?? [];
  const buttons = Array.filter(children, ({ type }) => type === "uiButton").length;
  const menus = Array.filter(children, ({ type }) => type === "uiMenu").length;

  return buttons < BLOCK_UI_LIMITS.buttonsPerActions && children.length - menus < ZONE_SLOTS;
};

interface ToggleOptions {
  readonly run: FuzzRun;
  readonly zone: BlockUiNode;
  readonly handle: string;
}

const heldNode = (run: FuzzRun, child: BlockUiNode) =>
  Option.flatMap(stringAttr(child, "slot"), (slot) =>
    Option.flatMap(
      Array.findFirst(run.slots, (held) => held.slot === slot),
      ({ tree }) => Array.head(tree.content),
    ),
  );

const zoneLabel = (run: FuzzRun, child: BlockUiNode) =>
  child.type === BLOCK_UI_AUDIENCE_SLOT
    ? Option.flatMap(heldNode(run, child), (held) => stringAttr(held, "label"))
    : stringAttr(child, "label");

const withToggle = ({ run, zone, handle }: ToggleOptions): BlockUiNode => {
  const children = zone.content ?? [];
  const group = {
    taken: new Set(
      Array.filterMap(children, (child) => Option.map(zoneLabel(run, child), normalizedLabel)),
    ),
  };
  const toggle = {
    type: "uiButton",
    attrs: {
      buttonType: "toggle",
      label: uniqueLabel({ group, label: run.text.label(ACTION), max: ACTION }),
      section: handle,
    },
  };
  const menuAt = Array.findFirstIndex(children, ({ type }) => type === "uiMenu");

  return {
    ...zone,
    content: Option.match(menuAt, {
      onNone: () => [...children, toggle],
      onSome: (index) => [...children.slice(0, index), toggle, ...children.slice(index)],
    }),
  };
};

interface ZoneToggleOptions {
  readonly run: FuzzRun;
  readonly document: BlockUiDocument;
  readonly handle: string;
}

const nodeCount = (document: BlockUiDocument) =>
  Array.filter(Array.flatMap(document.content, visit), ({ type }) => type !== "text").length;

const toggleInZone = ({ run, document, handle }: ZoneToggleOptions) =>
  Option.flatMap(rootZoneIndex(document.content), (index) =>
    hasRoom(document.content[index]) && nodeCount(document) < BLOCK_UI_LIMITS.nodes
      ? Option.some({
          ...document,
          content: Array.replace(
            document.content,
            index,
            withToggle({ run, zone: document.content[index], handle }),
          ),
        })
      : Option.none(),
  );

const titled = (run: FuzzRun, toggled: HashSet.HashSet<string>) => {
  const title = (node: BlockUiNode): BlockUiNode => ({
    ...node,
    ...(isUnreachable(node, toggled)
      ? { attrs: { ...node.attrs, title: run.text.title(SHORT) } }
      : {}),
    ...(node.content === undefined ? {} : { content: Array.map(node.content, title) }),
  });

  return title;
};

const unreachableHandles = (document: BlockUiDocument) => {
  const nodes = Array.flatMap(document.content, visit);
  const toggled = toggledHandles(nodes);

  return Array.filterMap(nodes, (node) =>
    isUnreachable(node, toggled) ? stringAttr(node, "handle") : Option.none(),
  );
};

export const reachCollapsedSections = (run: FuzzRun, document: BlockUiDocument) => {
  const toggledOnce = Array.reduce(unreachableHandles(document), document, (current, handle) =>
    Option.getOrElse(toggleInZone({ run, document: current, handle }), () => current),
  );
  const toggled = toggledHandles(Array.flatMap(toggledOnce.content, visit));

  return { ...toggledOnce, content: Array.map(toggledOnce.content, titled(run, toggled)) };
};
