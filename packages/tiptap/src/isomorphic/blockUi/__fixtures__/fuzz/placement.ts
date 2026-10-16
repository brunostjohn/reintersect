import type { NodeType } from "@tiptap/pm/model";
import type { FuzzRun } from "./run.ts";
import type { FuzzAttrs, NestingFlags, Placement } from "./types.ts";
import { Array, HashSet } from "effect";
import { BLOCK_UI_LIMITS } from "#isomorphic/blockUi/limits.ts";
import { BLOCK_UI_ROOT } from "#isomorphic/blockUi/names.ts";
import { newLabelGroup } from "./attrsShared.ts";
import {
  isAudienceSlot,
  levelsBelow,
  MAX_DEPTH,
  NEVER_GENERATED,
  reachableTypes,
} from "./catalog.ts";

const FORM_ONLY = HashSet.make("uiTextInput", "uiDateTimePicker");
const WIDE = HashSet.make("uiTable", "uiChart", "uiProse");
const LISTS = HashSet.make("bulletList", "orderedList");
const PROSE_BLOCKS = HashSet.make("heading", "codeBlock");
const PROSE_RESERVE = 300;
const DEEPEST_CAP = MAX_DEPTH + 1;

const LABEL_GROUPS = HashSet.make(
  "uiChoiceGroup",
  "uiMenu",
  "uiTabs",
  "uiActions",
  "uiRow",
  "uiFacts",
  "uiMetrics",
);

export const rootPlacement = (allowance: number): Placement => ({
  parent: BLOCK_UI_ROOT,
  parentAttrs: undefined,
  depth: 0,
  allowance,
  form: false,
  audience: false,
  tabs: false,
  section: false,
  column: false,
  stack: false,
  quoted: false,
  lists: 0,
  labels: undefined,
  prose: undefined,
});

const nestsTwice = (type: NodeType, flags: NestingFlags) =>
  (type.name === "uiForm" && flags.form) ||
  (type.name === "uiTabs" && flags.tabs) ||
  (type.name === "uiSection" && flags.section) ||
  (type.name === "uiStack" && flags.stack) ||
  (type.name === "blockquote" && flags.quoted);

const breaksPlacement = (type: NodeType, flags: NestingFlags) =>
  (HashSet.has(WIDE, type.name) && flags.column) ||
  (HashSet.has(FORM_ONLY, type.name) && !flags.form) ||
  (HashSet.has(LISTS, type.name) && flags.lists >= BLOCK_UI_LIMITS.proseListDepth) ||
  (HashSet.has(PROSE_BLOCKS, type.name) && (flags.quoted || flags.lists > 0)) ||
  (isAudienceSlot(type) && (flags.form || flags.audience));

const breaksRules = (type: NodeType, flags: NestingFlags) =>
  HashSet.has(NEVER_GENERATED, type.name) ||
  nestsTwice(type, flags) ||
  breaksPlacement(type, flags);

export const allowedAt = (run: FuzzRun, type: NodeType, placement: Placement) =>
  !(breaksRules(type, placement) || (type.name === "uiImage" && run.imagesLeft <= 0)) &&
  placement.depth + levelsBelow(type) <= MAX_DEPTH;

const nestedFlags = (parent: NestingFlags, type: NodeType): NestingFlags => ({
  form: parent.form || type.name === "uiForm",
  audience: parent.audience,
  tabs: parent.tabs || type.name === "uiTabs",
  section: parent.section || type.name === "uiSection",
  column: parent.column || type.name === "uiColumn",
  stack: parent.stack || type.name === "uiStack",
  quoted: parent.quoted || type.name === "blockquote",
  lists: parent.lists + (HashSet.has(LISTS, type.name) ? 1 : 0),
});

export interface ChildPlacementOptions {
  readonly run: FuzzRun;
  readonly parent: Placement;
  readonly type: NodeType;
  readonly attrs: FuzzAttrs | undefined;
}

export const childPlacement = ({ run, parent, type, attrs }: ChildPlacementOptions): Placement => ({
  ...nestedFlags(parent, type),
  parent: type.name,
  parentAttrs: attrs,
  depth: parent.depth + 1,
  allowance: parent.allowance - 1,
  labels: HashSet.has(LABEL_GROUPS, type.name) ? newLabelGroup() : undefined,
  prose:
    type.name === "uiProse"
      ? { left: Math.min(BLOCK_UI_LIMITS.proseText - PROSE_RESERVE, run.textLeft) }
      : parent.prose,
});

const flagsKey = (type: NodeType, flags: NestingFlags) =>
  `${type.name}|${flags.form}|${flags.audience}|${flags.tabs}|${flags.section}|${flags.column}|${flags.stack}|${flags.quoted}|${flags.lists}`;

const reachable = new Map<string, number>();

export const reachableDepth = (type: NodeType, flags: NestingFlags): number => {
  if (type.isText || type.isLeaf) return 0;

  const key = flagsKey(type, flags);
  const known = reachable.get(key);

  if (known !== undefined) return known;

  const inner = nestedFlags(flags, type);
  const below = Array.map(
    Array.filter(reachableTypes(type), (child) => !breaksRules(child, inner)),
    (child) => (child.isText ? 0 : 1 + reachableDepth(child, inner)),
  );
  const depth = Math.min(DEEPEST_CAP, Math.max(0, ...below));

  reachable.set(key, depth);

  return depth;
};
