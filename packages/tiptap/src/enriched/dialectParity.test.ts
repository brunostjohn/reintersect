import { getSchema } from "@tiptap/core";
import { describe, expect, it } from "vitest";
import { TiptapContentTypeSchema } from "#isomorphic/contentTypes.ts";
import { getBaseExtensions } from "#isomorphic/extensions.ts";
import { STORY_GATE_MARK, STORY_NODE_TYPES } from "#isomorphic/story/attrs.ts";
import { MOBILE_SUPPORTED_MARK_TYPES, MOBILE_SUPPORTED_NODE_TYPES } from "./constants";
import { analyzeMobileEditability } from "./editability";

const MOBILE_BLOCKED_NODE_TYPES = [
  ...STORY_NODE_TYPES,
  "agentBlock",
  "customEmoji",
  "details",
  "detailsContent",
  "detailsSummary",
  "externalReference",
  "file",
  "filePlaceholder",
  "horizontalRule",
  "image",
  "imagePlaceholder",
  "integrationBlock",
  "mediaPlaceholder",
  "poll",
  "quote",
  "referenceBlock",
  "table",
  "tableCell",
  "tableHeader",
  "tableRow",
  "video",
  "videoMoment",
  "videoPlaceholder",
  "voiceMemo",
];
const MOBILE_BLOCKED_MARK_TYPES = ["provenance", STORY_GATE_MARK];
const schemas = TiptapContentTypeSchema.literals.map((type) =>
  getSchema(getBaseExtensions({ type })),
);

const nodeTypes = [...new Set(schemas.flatMap((schema) => Object.keys(schema.nodes)))].sort();
const markTypes = [...new Set(schemas.flatMap((schema) => Object.keys(schema.marks)))].sort();

describe("enriched dialect parity with the current web schema", () => {
  it("explicitly accounts for every canonical node across all content types", () => {
    expect([...MOBILE_SUPPORTED_NODE_TYPES, ...MOBILE_BLOCKED_NODE_TYPES].sort()).toStrictEqual(
      nodeTypes,
    );
  });

  it("explicitly accounts for every canonical mark across all content types", () => {
    expect([...MOBILE_SUPPORTED_MARK_TYPES, ...MOBILE_BLOCKED_MARK_TYPES].sort()).toStrictEqual(
      markTypes,
    );
  });

  it.each(MOBILE_BLOCKED_NODE_TYPES.filter((type) => type !== "file" && type !== "image"))(
    "blocks editing %s instead of dropping it",
    (type) => {
      expect(analyzeMobileEditability({ type: "doc", content: [{ type }] }).editable).toBe(false);
    },
  );

  it.each(MOBILE_BLOCKED_MARK_TYPES)("blocks editing the %s mark", (type) => {
    expect(
      analyzeMobileEditability({
        type: "doc",
        content: [
          { type: "paragraph", content: [{ type: "text", text: "Source", marks: [{ type }] }] },
        ],
      }).editable,
    ).toBe(false);
  });
});
