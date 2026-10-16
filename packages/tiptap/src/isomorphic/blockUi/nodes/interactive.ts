import { blockUiContainer, blockUiLeaf } from "./factory.ts";

const FIELD_ATTRS = ["input", "label"];

export const UiActions = blockUiContainer({
  name: "uiActions",
  attrs: [],
});

export const UiButton = blockUiLeaf({
  name: "uiButton",
  attrs: [
    "buttonType",
    "label",
    "icon",
    "iconOnly",
    "action",
    "href",
    "copy",
    "section",
    "intent",
    "confirm",
  ],
});

export const UiMenu = blockUiContainer({
  name: "uiMenu",
  attrs: ["label", "icon"],
});

export const UiMenuItem = blockUiLeaf({
  name: "uiMenuItem",
  attrs: ["itemType", "label", "icon", "action", "href", "copy", "intent", "confirm"],
});

export const UiMenuSeparator = blockUiLeaf({
  name: "uiMenuSeparator",
  attrs: [],
});

export const UiForm = blockUiContainer({
  name: "uiForm",
  attrs: ["action"],
});

export const UiChoiceGroup = blockUiContainer({
  name: "uiChoiceGroup",
  attrs: [
    ...FIELD_ATTRS,
    "multiple",
    "appearance",
    "scope",
    "results",
    "anonymous",
    "clearable",
    "onChange",
    "value",
  ],
});

export const UiChoice = blockUiLeaf({
  name: "uiChoice",
  attrs: ["value", "label", "description", "count"],
});

export const UiSelect = blockUiLeaf({
  name: "uiSelect",
  attrs: [
    ...FIELD_ATTRS,
    "scope",
    "placeholder",
    "options",
    "search",
    "onChange",
    "value",
    "selectedLabel",
  ],
});

export const UiToggle = blockUiLeaf({
  name: "uiToggle",
  attrs: [...FIELD_ATTRS, "scope", "description", "value", "onChange"],
});

export const UiTextInput = blockUiLeaf({
  name: "uiTextInput",
  attrs: [...FIELD_ATTRS, "placeholder", "multiline", "required", "maxLength", "value"],
});

export const UiDateTimePicker = blockUiLeaf({
  name: "uiDateTimePicker",
  attrs: [...FIELD_ATTRS, "mode", "required", "value", "min", "max"],
});
