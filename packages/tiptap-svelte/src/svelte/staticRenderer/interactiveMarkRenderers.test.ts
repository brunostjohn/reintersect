// @vitest-environment jsdom

import { describe, expect, it, vi } from "vitest";
import { ProvenanceMark } from "#svelte/marks/provenance/index.ts";
import { interactiveMarkRenderers } from "./interactiveMarkRenderers";

vi.mock("#svelte/marks/provenance/InteractiveProvenance.svelte", () => ({
  default: () => undefined,
}));
vi.mock("#svelte/nodes/story/gate/GateMark.svelte", () => ({ default: vi.fn() }));

describe("interactiveMarkRenderers", () => {
  const renderProvenance = (attrs: unknown) =>
    interactiveMarkRenderers.provenance({
      mark: { type: "provenance", attrs },
      children: "cited sentence",
    });

  it("passes decoded sources to the provenance mark", () => {
    const sources = [
      { kind: "post", ref: "post-1", quote: "ship on Friday" },
      { kind: "reply", ref: "reply-9", quote: null },
    ];
    const config = renderProvenance({ sources });

    expect(config.component).toBe(ProvenanceMark);
    expect(config.props?.sources).toStrictEqual(sources);
  });

  it("withholds sources the schema rejects", () => {
    const rejected = [
      { sources: [] },
      { sources: [{ ref: "post-1", quote: null }] },
      { sources: [{ kind: "thread", ref: "post-1", quote: null }] },
      { sources: [{ kind: "post", ref: "", quote: null }] },
      { sources: [{ kind: "post", ref: "post-1" }] },
      { sources: "post-1" },
      {},
      null,
      undefined,
    ];

    for (const attrs of rejected) {
      const config = renderProvenance(attrs);

      expect(config.component).toBe(ProvenanceMark);
      expect(config.props?.sources).toBeNull();
    }
  });

  it("keeps the cited text when the sources are rejected", () => {
    const config = renderProvenance({ sources: [{ kind: "thread", ref: "post-1" }] });

    expect(config.children).toHaveLength(1);
    expect(config.children[0]).toMatchObject({ props: { html: "cited sentence" } });
  });
});
