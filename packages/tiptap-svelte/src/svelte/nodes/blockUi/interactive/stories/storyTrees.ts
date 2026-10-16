import type { BlockUiDocument, BlockUiNode } from "@reintersect/tiptap/isomorphic/blockUi";
import type {
  IntegrationBlockTally,
  IntegrationBlockVoter,
} from "#svelte/nodes/blockUi/context/index.ts";

export interface NodeAttrs {
  readonly [key: string]: unknown;
}

export const node = (
  type: string,
  attrs?: NodeAttrs,
  content?: ReadonlyArray<BlockUiNode>,
): BlockUiNode => ({
  type,
  ...(attrs === undefined ? {} : { attrs }),
  ...(content === undefined ? {} : { content }),
});

export const block = (
  summary: string,
  ...content: ReadonlyArray<BlockUiNode>
): BlockUiDocument => ({
  type: "uiBlock",
  attrs: { catalog: 1, summary },
  content,
});

export const line = (text: string) => node("uiText", undefined, [{ type: "text", text }]);

export const button = (attrs: NodeAttrs) => node("uiButton", attrs);

export const actions = (...buttons: ReadonlyArray<BlockUiNode>) =>
  node("uiActions", undefined, buttons);

export const choice = (value: string, label: string, attrs?: NodeAttrs) =>
  node("uiChoice", { value, label, ...attrs });

export const choiceGroup = (attrs: NodeAttrs, ...choices: ReadonlyArray<BlockUiNode>) =>
  node("uiChoiceGroup", attrs, choices);

const voter = (memberId: string, name: string): IntegrationBlockVoter => ({
  memberId,
  name,
  imageUrl: undefined,
});

export const ADA = voter("ada", "Ada Lovelace");
export const GRACE = voter("grace", "Grace Hopper");
export const ALAN = voter("alan", "Alan Turing");
export const KATHERINE = voter("katherine", "Katherine Johnson");
export const LINUS = voter("linus", "Linus Torvalds");

export const tally = (
  input: string,
  value: string,
  voters: ReadonlyArray<IntegrationBlockVoter>,
): IntegrationBlockTally => ({ input, value, count: voters.length, voters });

export const anonymousTally = (input: string, value: string, count: number) => ({
  input,
  value,
  count,
  voters: [],
});
