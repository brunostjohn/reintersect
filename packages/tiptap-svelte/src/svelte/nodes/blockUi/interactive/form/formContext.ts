import type { DispatchFeedback } from "#svelte/nodes/blockUi/interactive/feedback/feedback.svelte.ts";
import { getContext, setContext } from "svelte";

const FORM_KEY: unique symbol = Symbol.for("@reintersect/tiptap/block-ui-form");

export interface BlockUiFormContext {
  readonly noteId: string;
  readonly feedback: DispatchFeedback;
  readonly submitting: boolean;
}

export const setBlockUiForm = (form: BlockUiFormContext) => setContext(FORM_KEY, form);

export const useBlockUiForm = () => getContext<BlockUiFormContext | undefined>(FORM_KEY);
