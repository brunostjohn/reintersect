import type { AnyAgentMdxTagMeta } from "./types";
import { describe, expect, it } from "vitest";
import { VIDEO_MOMENT_META } from "./inlineTags";
import { VIDEO_META } from "./mediaTags";

const SELF_CLOSING_TAG = /<([A-Z][A-Za-z0-9]*)((?:\s+[A-Za-z]+=(?:"[^"]*"|\{[^}]*\}))*)\s*\/>/;
const ATTRIBUTE_NAME = /([A-Za-z]+)=/g;

const parseSelfClosingTag = (source: string) => {
  const match = SELF_CLOSING_TAG.exec(source);

  return {
    name: match?.[1],
    attributeNames: [...(match?.[2] ?? "").matchAll(ATTRIBUTE_NAME)].map(([, name]) => name),
  };
};

describe("video tag metas", () => {
  it.each([
    { meta: VIDEO_META, placement: "block", attributeNames: ["assetId", "start"] },
    {
      meta: VIDEO_MOMENT_META,
      placement: "inline",
      attributeNames: ["assetId", "time", "label"],
    },
  ])(
    "$meta.name is a self-closing $placement tag whose example parses",
    ({ meta, placement, attributeNames }) => {
      const anyMeta: AnyAgentMdxTagMeta = meta;

      expect(anyMeta.selfClosing).toBe(true);
      expect(anyMeta.placement).toBe(placement);
      expect(Object.keys(anyMeta.propDescriptions)).toEqual(attributeNames);
      expect(parseSelfClosingTag(anyMeta.example)).toEqual({
        name: anyMeta.name,
        attributeNames,
      });
    },
  );
});
