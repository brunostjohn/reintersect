import type { ButtonAttrs } from "@reintersect/tiptap/isomorphic/blockUi";
import type { IntegrationBlockMode } from "#svelte/nodes/blockUi/context/index.ts";
import { STATIC_BUTTON_TYPES } from "@reintersect/tiptap/isomorphic/blockUiView";
import { Array } from "effect";

export interface ButtonVisibilityOptions {
  readonly buttonType: ButtonAttrs["buttonType"];
  readonly mode: IntegrationBlockMode;
  readonly inForm: boolean;
}

export const isButtonVisible = ({ buttonType, mode, inForm }: ButtonVisibilityOptions) =>
  Array.contains(STATIC_BUTTON_TYPES, buttonType) ||
  (mode.kind !== "static" && (buttonType !== "submit" || inForm));
