const EMPTY_CONTENT_NODE_TYPES = new Set(["paragraph", "text", "hardBreak"]);
const PLACEHOLDER_NODE_TYPES = new Set([
  "filePlaceholder",
  "imagePlaceholder",
  "integrationBlockPlaceholder",
  "mediaPlaceholder",
  "videoPlaceholder",
]);

export const isPotentiallyEmptyContentNode = (type: string | undefined): boolean =>
  type !== undefined && EMPTY_CONTENT_NODE_TYPES.has(type);

export const isPlaceholderContentNode = (type: string | undefined): boolean =>
  type !== undefined && PLACEHOLDER_NODE_TYPES.has(type);
