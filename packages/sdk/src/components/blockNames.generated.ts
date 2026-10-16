export const BLOCK_UI_ROOT = "uiBlock";
export const BLOCK_UI_UNSUPPORTED = "uiUnsupported";
export const BLOCK_UI_UNSUPPORTED_INLINE = "uiUnsupportedInline";
export const BLOCK_UI_AUDIENCE_SLOT = "uiAudienceSlot";
export const BLOCK_UI_FLOW_GROUP = "uiFlow";
export const BLOCK_UI_INLINE_GROUP = "uiInline";

export const BLOCK_UI_TEXTBLOCK_NODES = [
  "uiText",
  "uiHeaderLeading",
  "uiHeaderTitle",
  "uiHeaderTrailing",
  "uiMetaItem",
  "uiFact",
  "uiItemLeading",
  "uiItemTitle",
  "uiItemDescription",
  "uiItemTrailing",
] as const;

export const BLOCK_UI_CONTAINER_NODES = [
  BLOCK_UI_ROOT,
  "uiHeader",
  "uiSection",
  "uiFooter",
  "uiStack",
  "uiRow",
  "uiColumns",
  "uiColumn",
  "uiActions",
  "uiMenu",
  "uiMetaList",
  "uiFacts",
  "uiMetrics",
  "uiItemList",
  "uiItem",
  "uiSteps",
  "uiCallout",
  "uiForm",
  "uiTabs",
  "uiTab",
  "uiChoiceGroup",
  "uiProse",
  "uiQuote",
  ...BLOCK_UI_TEXTBLOCK_NODES,
] as const;

export const BLOCK_UI_LEAF_NODES = [
  "uiMenuItem",
  "uiMenuSeparator",
  "uiMetric",
  "uiStep",
  "uiChoice",
  "uiSelect",
  "uiDivider",
  "uiProgress",
  "uiAvatarStack",
  "uiTable",
  "uiChart",
  "uiImage",
  "uiFile",
  "uiReference",
  "uiButton",
  "uiToggle",
  "uiTextInput",
  "uiDateTimePicker",
  BLOCK_UI_UNSUPPORTED,
  BLOCK_UI_AUDIENCE_SLOT,
] as const;

export const BLOCK_UI_INLINE_NODES = [
  "uiTime",
  "uiDuration",
  "uiIcon",
  "uiBadge",
  "uiStatus",
  "uiPerson",
  BLOCK_UI_UNSUPPORTED_INLINE,
] as const;

export const BLOCK_UI_NODES = [
  ...BLOCK_UI_CONTAINER_NODES,
  ...BLOCK_UI_LEAF_NODES,
  ...BLOCK_UI_INLINE_NODES,
] as const;

export const BLOCK_UI_REUSED_TEXTBLOCK_NODES = ["paragraph", "heading", "codeBlock"] as const;

export const BLOCK_UI_REUSED_NODES = [
  "text",
  "hardBreak",
  "mention",
  "emoji",
  "bulletList",
  "orderedList",
  "listItem",
  "blockquote",
  ...BLOCK_UI_REUSED_TEXTBLOCK_NODES,
] as const;

export const BLOCK_UI_MARKS = ["bold", "italic", "strike", "code", "link"] as const;

export const BLOCK_UI_FLOW_PARENTS = [
  BLOCK_UI_ROOT,
  "uiSection",
  "uiStack",
  "uiColumn",
  "uiTab",
  "uiForm",
  "uiActions",
] as const;

export const BLOCK_UI_TEXT_WRAPPING_PARENTS = [
  BLOCK_UI_ROOT,
  "uiSection",
  "uiStack",
  "uiRow",
  "uiColumn",
  "uiCallout",
  "uiTab",
  "uiForm",
  "uiFooter",
] as const;

export const BLOCK_UI_AUDIENCE_NODES = [
  "uiSection",
  "uiStack",
  "uiRow",
  "uiColumns",
  "uiCallout",
  "uiTabs",
  "uiDivider",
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
  "uiActions",
  "uiButton",
  "uiMenu",
  "uiForm",
  "uiChoiceGroup",
  "uiSelect",
  "uiToggle",
  "uiTextInput",
  "uiDateTimePicker",
] as const;

export type BlockUiNodeName = (typeof BLOCK_UI_NODES)[number];
export type BlockUiContainerName = (typeof BLOCK_UI_CONTAINER_NODES)[number];
export type BlockUiLeafName =
  | (typeof BLOCK_UI_LEAF_NODES)[number]
  | (typeof BLOCK_UI_INLINE_NODES)[number];
export type BlockUiReusedNodeName = (typeof BLOCK_UI_REUSED_NODES)[number];
export type BlockUiMarkName = (typeof BLOCK_UI_MARKS)[number];
export type BlockUiAudienceNodeName = (typeof BLOCK_UI_AUDIENCE_NODES)[number];
