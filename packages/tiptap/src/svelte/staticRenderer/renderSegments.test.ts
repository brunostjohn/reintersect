import { createRender } from "@humanspeak/svelte-render";
import { describe, expect, it } from "vitest";
import { RawHtml } from "./components";
import {
  planRenderSegments,
  type SvelteRenderConfig,
  sanitizeRenderConfigs,
} from "./renderSegments";

describe("renderSegments", () => {
  const component = createRender(RawHtml, { html: "<strong>Component</strong>" });

  describe("sanitizeRenderConfigs", () => {
    it("normalizes missing configs to an empty array", () => {
      expect(sanitizeRenderConfigs(undefined)).toStrictEqual([]);
    });

    it("normalizes one config to an array", () => {
      expect(sanitizeRenderConfigs("hello")).toStrictEqual(["hello"]);
    });

    it("filters falsey configs from arrays", () => {
      const configs = ["a", undefined, "", component, "b"] as unknown as SvelteRenderConfig[];

      expect(sanitizeRenderConfigs(configs)).toStrictEqual(["a", component, "b"]);
    });
  });

  describe("planRenderSegments", () => {
    it("collapses purely static HTML into one full HTML string", () => {
      expect(planRenderSegments(["<p>A</p>", "<p>B</p>"])).toMatchObject({
        appendOnlyComponentChildren: [],
        fullHtml: "<p>A</p><p>B</p>",
        hasComponent: false,
        requiresOrderedComponentChildren: false,
      });
    });

    it("never inserts whitespace between block segments", () => {
      // Rendered via {@html} under ProseMirror's white-space: break-spaces —
      // separator newlines would paint phantom blank lines.
      const plan = planRenderSegments(["<p>A</p>", component, "<p>B</p>"]);

      expect(plan.fullHtml).toBe("<p>A</p><p>B</p>");
      expect(plan.collapsedChildren).toHaveLength(3);
    });

    it("separates static HTML before a component", () => {
      const plan = planRenderSegments(["before", component]);

      expect(plan.fullHtml).toBe("before");
      expect(plan.appendOnlyComponentChildren).toStrictEqual([component]);
      expect(plan.collapsedChildren).toHaveLength(2);
      expect(plan.hasComponent).toBe(true);
      expect(plan.requiresOrderedComponentChildren).toBe(false);
    });

    it("detects static HTML after a component", () => {
      const plan = planRenderSegments(["before", component, "after"]);

      expect(plan.fullHtml).toBe("beforeafter");
      expect(plan.appendOnlyComponentChildren).toStrictEqual([component]);
      expect(plan.collapsedChildren).toHaveLength(3);
      expect(plan.hasComponent).toBe(true);
      expect(plan.requiresOrderedComponentChildren).toBe(true);
    });
  });
});
