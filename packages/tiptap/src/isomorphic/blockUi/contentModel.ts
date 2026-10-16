import type { BlockUiContainerName, BlockUiLeafName } from "./names.ts";
import { Array, HashSet, Match } from "effect";
import {
  BLOCK_UI_AUDIENCE_SLOT,
  BLOCK_UI_CONTAINER_NODES,
  BLOCK_UI_FLOW_GROUP,
  BLOCK_UI_INLINE_GROUP,
  BLOCK_UI_INLINE_NODES,
  BLOCK_UI_LEAF_NODES,
  BLOCK_UI_UNSUPPORTED,
} from "./names.ts";

export interface BlockUiNodeShape {
  readonly content?: string;
  readonly group?: string;
  readonly inline?: boolean;
  readonly marks?: string;
}

export const BLOCK_UI_FLOW_CONTENT = `${BLOCK_UI_FLOW_GROUP}+`;
export const BLOCK_UI_INLINE_CONTENT = `(inline | ${BLOCK_UI_INLINE_GROUP})+`;

const ROOT_BODY = `(${BLOCK_UI_FLOW_GROUP} | uiSection | uiColumns | uiTabs | uiForm)+`;
const GLYPH_ATOM = "(uiIcon | uiPerson | uiStatus)";

export const BLOCK_UI_CONTENT: { readonly [Name in BlockUiContainerName]: string } = {
  uiBlock: `uiHeader | uiHeader? (${ROOT_BODY} uiActions? | uiActions) uiFooter?`,
  uiHeader: "uiHeaderLeading? uiHeaderTitle uiHeaderTrailing?",
  uiSection: `(${BLOCK_UI_FLOW_GROUP} | uiColumns | uiTabs | uiForm)+`,
  uiFooter: "(uiText | uiMetaList)",
  uiStack: BLOCK_UI_FLOW_CONTENT,
  uiRow: "(uiText | uiAvatarStack){1,2} (uiButton | uiMenu){0,3}",
  uiColumns: "uiColumn{2,3}",
  uiColumn: BLOCK_UI_FLOW_CONTENT,
  uiActions: `(uiButton | ${BLOCK_UI_AUDIENCE_SLOT}){1,6} uiMenu? | uiMenu`,
  uiMenu: "(uiMenuItem | uiMenuSeparator)+",
  uiMetaList: "uiMetaItem{1,6}",
  uiFacts: "uiFact+",
  uiMetrics: "uiMetric{1,6}",
  uiItemList: "uiItem+",
  uiItem: "uiItemLeading? uiItemTitle uiItemDescription? uiItemTrailing?",
  uiSteps: "uiStep+",
  uiCallout: "(uiText | uiProse | uiMetaList)+",
  uiForm: `(${BLOCK_UI_FLOW_GROUP} | uiSection | uiColumns)+ uiActions`,
  uiTabs: "uiTab{2,6}",
  uiTab: `(${BLOCK_UI_FLOW_GROUP} | uiSection | uiColumns | uiForm)+`,
  uiChoiceGroup: "uiChoice+",
  uiProse: "(paragraph | heading | bulletList | orderedList | blockquote | codeBlock)+",
  uiQuote: "paragraph+",
  uiText: BLOCK_UI_INLINE_CONTENT,
  uiHeaderLeading: GLYPH_ATOM,
  uiHeaderTitle: BLOCK_UI_INLINE_CONTENT,
  uiHeaderTrailing: "(uiTime | uiStatus | uiBadge | uiDuration | text+)",
  uiMetaItem: BLOCK_UI_INLINE_CONTENT,
  uiFact: BLOCK_UI_INLINE_CONTENT,
  uiItemLeading: GLYPH_ATOM,
  uiItemTitle: BLOCK_UI_INLINE_CONTENT,
  uiItemDescription: BLOCK_UI_INLINE_CONTENT,
  uiItemTrailing: "(uiStatus | uiBadge | uiTime | uiDuration){1,2} | text+",
};

const FLOW_NODES = HashSet.make<ReadonlyArray<string>>(
  "uiStack",
  "uiRow",
  "uiCallout",
  "uiDivider",
  BLOCK_UI_UNSUPPORTED,
  BLOCK_UI_AUDIENCE_SLOT,
  "uiText",
  "uiProse",
  "uiQuote",
  "uiMetaList",
  "uiFacts",
  "uiMetrics",
  "uiItemList",
  "uiSteps",
  "uiProgress",
  "uiAvatarStack",
  "uiTable",
  "uiChart",
  "uiImage",
  "uiFile",
  "uiReference",
  "uiChoiceGroup",
  "uiSelect",
  "uiToggle",
  "uiTextInput",
  "uiDateTimePicker",
);
const INLINE_NODES = HashSet.make<ReadonlyArray<string>>(...BLOCK_UI_INLINE_NODES);

const placementOf = (name: string) =>
  Match.value(name).pipe(
    Match.when(
      (type) => HashSet.has(FLOW_NODES, type),
      () => ({ group: BLOCK_UI_FLOW_GROUP }),
    ),
    Match.when(
      (type) => HashSet.has(INLINE_NODES, type),
      () => ({ group: BLOCK_UI_INLINE_GROUP, inline: true }),
    ),
    Match.orElse(() => ({})),
  );

export const blockUiContainerSpec = (name: BlockUiContainerName) => ({
  content: BLOCK_UI_CONTENT[name],
  ...placementOf(name),
});

export const blockUiLeafSpec = (name: BlockUiLeafName) => ({ atom: true, ...placementOf(name) });

const REUSED_NODE_SHAPES: ReadonlyArray<readonly [string, BlockUiNodeShape]> = [
  ["paragraph", { content: "inline*", group: "block" }],
  ["mention", { group: "inline", inline: true }],
  ["blockquote", { content: "block+", group: "block" }],
  ["bulletList", { content: "listItem+", group: "block list" }],
  ["codeBlock", { content: "text*", group: "block", marks: "" }],
  ["hardBreak", { group: "inline", inline: true }],
  ["heading", { content: "inline*", group: "block" }],
  ["listItem", { content: "paragraph block*" }],
  ["orderedList", { content: "listItem+", group: "block list" }],
  ["text", { group: "inline", inline: true }],
  ["emoji", { group: "inline", inline: true }],
];

export const BLOCK_UI_EXCLUSIVE_MARKS = HashSet.make("code");

export const BLOCK_UI_NODE_SHAPES: ReadonlyArray<readonly [string, BlockUiNodeShape]> = [
  ...REUSED_NODE_SHAPES,
  ...Array.map(BLOCK_UI_CONTAINER_NODES, (name): readonly [string, BlockUiNodeShape] => [
    name,
    blockUiContainerSpec(name),
  ]),
  ...Array.map(
    [...BLOCK_UI_LEAF_NODES, ...BLOCK_UI_INLINE_NODES],
    (name): readonly [string, BlockUiNodeShape] => [name, placementOf(name)],
  ),
];
