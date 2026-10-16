import { blockUiContainer, blockUiLeaf } from "./factory.ts";

export const UiText = blockUiContainer({
  name: "uiText",
  attrs: ["muted", "maxLines"],
});

export const UiProse = blockUiContainer({
  name: "uiProse",
  attrs: [],
});

export const UiQuote = blockUiContainer({
  name: "uiQuote",
  attrs: ["by", "at", "href"],
});

export const UiTime = blockUiLeaf({
  name: "uiTime",
  attrs: ["datetime", "format"],
});

export const UiDuration = blockUiLeaf({
  name: "uiDuration",
  attrs: ["ms"],
});

export const UiIcon = blockUiLeaf({
  name: "uiIcon",
  attrs: ["name", "label", "tone"],
});

export const UiBadge = blockUiLeaf({
  name: "uiBadge",
  attrs: ["label", "tone", "swatch", "icon"],
});

export const UiStatus = blockUiLeaf({
  name: "uiStatus",
  attrs: ["state", "label"],
});

export const UiPerson = blockUiLeaf({
  name: "uiPerson",
  attrs: ["name", "memberId", "avatarAssetId", "avatarSrc", "href"],
});

export const UiUnsupportedInline = blockUiLeaf({
  name: "uiUnsupportedInline",
  attrs: [],
});
