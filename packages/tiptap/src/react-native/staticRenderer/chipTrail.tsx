import type { ReactNode } from "react";
import type { RenderableJSONContent } from "./types";
import { createContext, useContext } from "react";

const TRAILING_PUNCTUATION = /^[,.;:!?)\]}…]+/u;

const CHIP_NODE_TYPES: ReadonlySet<string> = new Set([
  "externalReference",
  "mention",
  "videoMoment",
]);

const ChipTrailContext = createContext<string | undefined>(undefined);

export const useChipTrail = () => useContext(ChipTrailContext);

interface SiblingOptions {
  node: RenderableJSONContent;
  parent: RenderableJSONContent | undefined;
  offset: number;
}

const siblingOf = ({ node, parent, offset }: SiblingOptions) => {
  const siblings = parent?.content ?? [];
  const index = siblings.indexOf(node);

  return index < 0 ? undefined : siblings[index + offset];
};

const leadingPunctuation = (node: RenderableJSONContent | undefined) =>
  node?.type === "text" ? node.text?.match(TRAILING_PUNCTUATION)?.[0] : undefined;

export const textAfterChip = (node: RenderableJSONContent, parent?: RenderableJSONContent) => {
  const text = node.text ?? "";
  const previous = siblingOf({ node, parent, offset: -1 });

  return previous && CHIP_NODE_TYPES.has(previous.type)
    ? text.replace(TRAILING_PUNCTUATION, "")
    : text;
};

export interface ChipTrailProps {
  node: RenderableJSONContent;
  parent?: RenderableJSONContent;
  children: ReactNode;
}

export const ChipTrail = ({ node, parent, children }: ChipTrailProps) => (
  <ChipTrailContext.Provider value={leadingPunctuation(siblingOf({ node, parent, offset: 1 }))}>
    {children}
  </ChipTrailContext.Provider>
);
