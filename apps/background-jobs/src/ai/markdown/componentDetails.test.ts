import type { AnyAgentMdxTagMeta } from "./types";
import { describe, expect, it } from "vitest";
import { AGENT_MDX_CATALOG } from "./catalog";
import { COMPOSITION_NOTES, describeComponents, referencedTagNames } from "./componentDetails";

const CATALOG: readonly AnyAgentMdxTagMeta[] = AGENT_MDX_CATALOG;

describe("describeComponents", () => {
  it("returns a container with the tags its example composes and the composition notes", () => {
    const details = describeComponents(["Steps"]);

    expect(details.components.map(({ name }) => name)).toEqual(["Steps"]);
    expect(details.components[0]?.children.map(({ name }) => name)).toEqual(["Step"]);
    expect(details.compositionNotes).toBe(COMPOSITION_NOTES);
    expect(details.unknown).toEqual([]);
    expect(details.available).toContain("Steps");
    expect(details.available).not.toContain("Step");
  });

  it("derives composition from examples rather than the parent field", () => {
    expect(
      describeComponents(["Comparison"]).components[0]?.children.map(({ name }) => name),
    ).toEqual(["Card"]);
    expect(describeComponents(["CTA"]).components[0]?.children.map(({ name }) => name)).toEqual([
      "Button",
    ]);
  });

  it("resolves a child or a differently cased name to its family once", () => {
    const details = describeComponents(["step", "Steps", " STEPS "]);

    expect(details.components.map(({ name }) => name)).toEqual(["Steps"]);
    expect(details.unknown).toEqual([]);
  });

  it("lists unknown names without failing and omits notes for self-closing tags", () => {
    const details = describeComponents(["Badge", "Nope"]);

    expect(details.components.map(({ name }) => name)).toEqual(["Badge"]);
    expect(details.components[0]?.children).toEqual([]);
    expect(details.compositionNotes).toBeUndefined();
    expect(details.unknown).toEqual(["Nope"]);
  });

  it("exposes every cataloged tag with its example, usage note, and attributes", () => {
    for (const meta of CATALOG) {
      const details = describeComponents([meta.name]);
      const reachable = details.components.flatMap((component) => [
        component,
        ...component.children,
      ]);
      const entry = reachable.find(({ name }) => name === meta.name);

      expect(entry?.example).toBe(meta.example);
      expect(entry?.whenToUse).toBe(meta.whenToUse);
      expect(entry?.attributes).toEqual(
        Object.entries(meta.propDescriptions).map(([name, description]) => ({ name, description })),
      );
    }
  });
});

describe("referencedTagNames", () => {
  it("never references the tag itself or an uncataloged tag", () => {
    for (const meta of CATALOG) {
      const referenced = referencedTagNames(meta);

      expect(referenced).not.toContain(meta.name);
      for (const name of referenced) {
        expect(CATALOG.map((entry) => entry.name)).toContain(name);
      }
    }
  });
});
