import type { AnyAgentMdxTagMeta } from "./types";
import { describe, expect, it } from "vitest";
import {
  AGENT_INLINE_TAG_NAMES,
  AGENT_MDX_CATALOG,
  AGENT_RENDERED_MDX_TAGS,
  AGENT_SUPERSEDED_MDX_TAGS,
} from "./catalog";
import { ASSET_REF_META } from "./inlineTags";

const CATALOG: readonly AnyAgentMdxTagMeta[] = AGENT_MDX_CATALOG;
const TAG_NAMES = CATALOG.map(({ name }) => name);

describe("AGENT_MDX_CATALOG", () => {
  it("uses unique PascalCase tag names", () => {
    expect(new Set(TAG_NAMES).size).toBe(TAG_NAMES.length);

    for (const name of TAG_NAMES) {
      expect(name).toMatch(/^[A-Z][A-Za-z0-9]*$/);
    }
  });

  it("keeps every inline tag self-closing", () => {
    for (const meta of CATALOG) {
      if (meta.placement === "inline") {
        expect(meta.selfClosing).toBe(true);
        expect(AGENT_INLINE_TAG_NAMES).toContain(meta.name);
      }
    }
  });

  it("cites video moments through AssetRef time instead of the superseded VideoMoment", () => {
    expect(TAG_NAMES).not.toContain("VideoMoment");
    expect(ASSET_REF_META.propDescriptions).toHaveProperty("time");
    expect(AGENT_SUPERSEDED_MDX_TAGS.map(({ name }) => name)).toEqual(["VideoMoment"]);
    expect(AGENT_RENDERED_MDX_TAGS.map(({ name }) => name)).toContain("VideoMoment");
    expect(AGENT_INLINE_TAG_NAMES).toContain("VideoMoment");
  });

  it("points every parent reference at a cataloged tag", () => {
    for (const meta of CATALOG) {
      if (meta.parent !== undefined) {
        expect(TAG_NAMES).toContain(meta.parent);
      }
    }
  });
});
