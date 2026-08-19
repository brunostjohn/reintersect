const ELEMENT_NODE = 1;
const TEXT_NODE = 3;

const hasNodeType = (value: unknown): value is { nodeType: number } =>
  typeof value === "object" && value !== null && "nodeType" in value;

export const isElementNode = (value: unknown): value is Element =>
  hasNodeType(value) && value.nodeType === ELEMENT_NODE;

export const isTextNode = (value: unknown): value is Text =>
  hasNodeType(value) && value.nodeType === TEXT_NODE;
