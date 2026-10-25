/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import type { JSONContent } from "@tiptap/core";
import { Schema } from "effect";

const ROOT = "../../../../..";

const INLINE_LEAF_TYPES = new Set(["text", "hardBreak", "emoji", "mention"]);

const leafText = (node: JSONContent) => {
  if (node.type === "text") return node.text ?? "";
  if (node.type === "hardBreak") return " ";

  const label = node.attrs?.text ?? node.attrs?.id;

  return node.type === "mention" && typeof label === "string" ? `@${label}` : "";
};

const collectPlainText = (node: JSONContent): string => {
  if (INLINE_LEAF_TYPES.has(node.type ?? "")) return leafText(node);

  const children = node.content ?? [];
  const separator = children.some((child) => !INLINE_LEAF_TYPES.has(child.type ?? "")) ? " " : "";

  return children.map(collectPlainText).join(separator);
};

export const effectSchemaMock = () => ({
  ...jest.requireActual(`${ROOT}/packages/database/src/circleAgent`),
  ...jest.requireActual(`${ROOT}/packages/effect/src/schema/circleChat`),
  ...jest.requireActual(`${ROOT}/packages/effect/src/schema/permalinkUrls`),
  ...jest.requireActual(`${ROOT}/packages/effect/src/schema/postReplyHints`),
  ...jest.requireActual(`${ROOT}/packages/effect/src/schema/replyPermalink`),
});

export const tiptapIsomorphicMock = () => ({
  ...jest.requireActual(`${ROOT}/packages/tiptap/src/isomorphic/anchor/schema`),
  ...jest.requireActual(`${ROOT}/packages/tiptap/src/isomorphic/anchor/textAnchor`),
  plainTextFromContent: (content: JSONContent | null | undefined) =>
    content ? collectPlainText(content).replace(/\s+/g, " ").trim() : "",
  UPLOAD_NODE_TYPES: ["file", "image", "video", "voiceMemo"],
});

export const tiptapValidatorsMock = () => ({
  JsonContentSchema: Schema.Record({ key: Schema.String, value: Schema.Unknown }),
});

export const zeroMutationsMock = () => ({
  ...jest.requireActual(`${ROOT}/packages/zero/src/mutations/dmExtras/systemData`),
  DmCallSystemDataSchema: Schema.Struct({
    type: Schema.Literal("call"),
    phase: Schema.Literal("scheduled", "started", "missed", "ended", "recap"),
  }),
});

export const zeroHelpersMock = () => ({
  ...jest.requireActual(`${ROOT}/packages/zero/src/helpers/turnState`),
  ...jest.requireActual(`${ROOT}/packages/zero/src/helpers/circleState`),
});

export const circleChatReadMarkerMock = () =>
  jest.requireActual(`${ROOT}/packages/database/src/circleChat/readMarker`);

export const apolloCdnMock = () => ({
  wrapApollo: (key?: string | null) => (key ? `https://apollo.test/${key}` : undefined),
});
