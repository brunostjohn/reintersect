// @vitest-environment jsdom
import { Either } from "effect";
import { describe, expect, it } from "vitest";
import {
  decodeProvenanceAttrs,
  type ProvenanceAttrs,
  provenanceAttrsFromHtml,
  provenanceAttrsToHtml,
  provenanceMark,
} from "#isomorphic/provenance/attrs.ts";

describe("provenance HTML attributes", () => {
  const spanWithSources = (sources: string | null) => {
    const element = document.createElement("span");

    element.setAttribute("data-provenance", "");
    if (sources !== null) {
      element.setAttribute("data-provenance-sources", sources);
    }

    return element;
  };

  it("round-trips rendered attributes back through parsing", () => {
    const attrs: ProvenanceAttrs = {
      sources: [
        { kind: "post", ref: "post-1", quote: "ship on Friday" },
        { kind: "reply", ref: "reply-9", quote: null },
      ],
    };
    const rendered = provenanceAttrsToHtml(attrs);
    const parsed = provenanceAttrsFromHtml(spanWithSources(rendered["data-provenance-sources"]));
    const decoded = decodeProvenanceAttrs(parsed);

    expect(Either.isRight(decoded)).toBe(true);
    if (Either.isRight(decoded)) {
      expect(decoded.right).toStrictEqual(attrs);
    }
  });

  it("parses an absent or malformed attribute to a null source list", () => {
    expect(provenanceAttrsFromHtml(spanWithSources(null))).toStrictEqual({ sources: null });
    expect(provenanceAttrsFromHtml(spanWithSources("{not json"))).toStrictEqual({ sources: null });
  });

  it("builds a mark only when citations are present", () => {
    const sources = [{ kind: "post", ref: "post-1", quote: null }] as const;

    expect(provenanceMark([])).toEqual([]);
    expect(provenanceMark(sources)).toEqual([{ type: "provenance", attrs: { sources } }]);
  });
});
