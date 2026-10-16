import { blockUiContainer, blockUiLeaf } from "./factory.ts";

export const UiMetaList = blockUiContainer({
  name: "uiMetaList",
  attrs: [],
});

export const UiMetaItem = blockUiContainer({
  name: "uiMetaItem",
  attrs: ["icon"],
});

export const UiFacts = blockUiContainer({
  name: "uiFacts",
  attrs: [],
});

export const UiFact = blockUiContainer({
  name: "uiFact",
  attrs: ["label"],
});

export const UiMetrics = blockUiContainer({
  name: "uiMetrics",
  attrs: [],
});

export const UiMetric = blockUiLeaf({
  name: "uiMetric",
  attrs: ["label", "value", "format", "unit", "currency", "delta", "trend"],
});

export const UiItemList = blockUiContainer({
  name: "uiItemList",
  attrs: [],
});

export const UiItem = blockUiContainer({
  name: "uiItem",
  attrs: ["href"],
});

export const UiItemLeading = blockUiContainer({
  name: "uiItemLeading",
  attrs: [],
});

export const UiItemTitle = blockUiContainer({
  name: "uiItemTitle",
  attrs: [],
});

export const UiItemDescription = blockUiContainer({
  name: "uiItemDescription",
  attrs: [],
});

export const UiItemTrailing = blockUiContainer({
  name: "uiItemTrailing",
  attrs: [],
});

export const UiSteps = blockUiContainer({
  name: "uiSteps",
  attrs: [],
});

export const UiStep = blockUiLeaf({
  name: "uiStep",
  attrs: ["label", "description", "state"],
});

export const UiProgress = blockUiLeaf({
  name: "uiProgress",
  attrs: ["label", "value", "max", "unit"],
});

export const UiAvatarStack = blockUiLeaf({
  name: "uiAvatarStack",
  attrs: ["label", "people"],
});

export const UiTable = blockUiLeaf({
  name: "uiTable",
  attrs: ["label", "columns", "rows", "pageSize"],
});

export const UiChart = blockUiLeaf({
  name: "uiChart",
  attrs: ["kind", "title", "format", "unit", "currency", "series"],
});

export const UiImage = blockUiLeaf({
  name: "uiImage",
  attrs: ["assetId", "src", "alt", "decorative", "aspect", "size", "width", "height"],
});

export const UiFile = blockUiLeaf({
  name: "uiFile",
  attrs: ["name", "href", "sizeBytes", "mimeType"],
});

export const UiReference = blockUiLeaf({
  name: "uiReference",
  attrs: ["url", "display"],
});
