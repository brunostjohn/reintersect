import { BLOCK_UI_AUDIENCE_SLOT } from "#isomorphic/blockUi/names.ts";
import { blockUiContainer, blockUiLeaf } from "./factory.ts";

export const UiHeader = blockUiContainer({
  name: "uiHeader",
  attrs: ["href"],
});

export const UiHeaderLeading = blockUiContainer({
  name: "uiHeaderLeading",
  attrs: [],
});

export const UiHeaderTitle = blockUiContainer({
  name: "uiHeaderTitle",
  attrs: [],
});

export const UiHeaderTrailing = blockUiContainer({
  name: "uiHeaderTrailing",
  attrs: [],
});

export const UiFooter = blockUiContainer({
  name: "uiFooter",
  attrs: [],
});

export const UiSection = blockUiContainer({
  name: "uiSection",
  attrs: ["handle", "title", "collapsed"],
});

export const UiStack = blockUiContainer({
  name: "uiStack",
  attrs: [],
});

export const UiRow = blockUiContainer({
  name: "uiRow",
  attrs: [],
});

export const UiColumns = blockUiContainer({
  name: "uiColumns",
  attrs: [],
});

export const UiColumn = blockUiContainer({
  name: "uiColumn",
  attrs: [],
});

export const UiCallout = blockUiContainer({
  name: "uiCallout",
  attrs: ["tone", "icon", "title"],
});

export const UiTabs = blockUiContainer({
  name: "uiTabs",
  attrs: ["label"],
});

export const UiTab = blockUiContainer({
  name: "uiTab",
  attrs: ["label", "icon", "count"],
});

export const UiDivider = blockUiLeaf({
  name: "uiDivider",
  attrs: [],
});

export const UiUnsupported = blockUiLeaf({
  name: "uiUnsupported",
  attrs: [],
});

export const UiAudienceSlot = blockUiLeaf({
  name: BLOCK_UI_AUDIENCE_SLOT,
  attrs: ["slot"],
});
