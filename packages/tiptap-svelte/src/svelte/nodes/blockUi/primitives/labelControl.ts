import type { LabelRole } from "@reintersect/tiptap/isomorphic/blockUiView";
import { Array } from "effect";
import { getContext, setContext } from "svelte";

export interface LabelControl {
  readonly onClamp?: (clamped: boolean) => void;
  readonly unclamped?: boolean;
}

const BLOCK_UI_LABEL_CONTROL_KEY: unique symbol = Symbol.for(
  "@reintersect/tiptap/block-ui-label-control",
);

const CONTROL_LABEL_ROLES: ReadonlyArray<LabelRole> = ["action", "tab", "option"];

const NO_REPORT: LabelControl = {};

export const provideLabelControl = (control: LabelControl = NO_REPORT) =>
  setContext(BLOCK_UI_LABEL_CONTROL_KEY, control);

export const useLabelControl = () =>
  getContext<LabelControl | undefined>(BLOCK_UI_LABEL_CONTROL_KEY);

export const isControlLabelRole = (labelRole: LabelRole) =>
  Array.contains(CONTROL_LABEL_ROLES, labelRole);
