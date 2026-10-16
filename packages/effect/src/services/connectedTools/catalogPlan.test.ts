import { describe, expect, it } from "@effect/vitest";
import { Array, Option } from "effect";
import { composioToolDocument } from "./catalogDocuments";
import { planToolkitSync } from "./catalogPlan";
import { catalogTool } from "./catalogTesting";

const tool = (slug: string, version = "20261001_00", deprecated = false) =>
  composioToolDocument(catalogTool({ slug, toolkit: "linear", version, deprecated }));

const indexed = Array.map(["A", "B", "C", "D"], (slug) => tool(`LINEAR_${slug}`));

describe("planToolkitSync", () => {
  it("deletes a tool the provider removed and leaves unchanged tools alone", () => {
    const plan = planToolkitSync({
      fetched: Array.take(indexed, 3),
      existing: indexed,
      previousDrop: Option.none(),
    });

    expect(plan.upserts).toEqual([]);
    expect(plan.deletions).toEqual(["composio-LINEAR_D"]);
    expect(Option.isNone(plan.guard)).toBe(true);
  });

  it("marks a deprecated tool instead of deleting it", () => {
    const plan = planToolkitSync({
      fetched: [...Array.take(indexed, 3), tool("LINEAR_D", "20261001_00", true)],
      existing: indexed,
      previousDrop: Option.none(),
    });

    expect(Array.map(plan.upserts, ({ slug, deprecated }) => [slug, deprecated])).toEqual([
      ["LINEAR_D", true],
    ]);
    expect(plan.deletions).toEqual([]);
  });

  it("updates a tool whose version moved on", () => {
    const plan = planToolkitSync({
      fetched: [tool("LINEAR_A", "20261015_00"), ...Array.drop(indexed, 1)],
      existing: indexed,
      previousDrop: Option.none(),
    });

    expect(Array.map(plan.upserts, ({ slug, version }) => [slug, version])).toEqual([
      ["LINEAR_A", "20261015_00"],
    ]);
  });

  it("keeps everything when a fetch comes back empty", () => {
    const plan = planToolkitSync({ fetched: [], existing: indexed, previousDrop: Option.none() });

    expect(plan.deletions).toEqual([]);
    expect(plan.removable).toHaveLength(4);
    expect(Option.map(plan.guard, ({ reason, confirmed }) => [reason, confirmed])).toEqual(
      Option.some(["empty-fetch", false]),
    );
  });

  it("holds a drop of more than half until the next sync agrees", () => {
    const first = planToolkitSync({
      fetched: Array.take(indexed, 1),
      existing: indexed,
      previousDrop: Option.none(),
    });
    const second = planToolkitSync({
      fetched: Array.take(indexed, 1),
      existing: indexed,
      previousDrop: Option.map(first.guard, ({ fingerprint }) => fingerprint),
    });
    const different = planToolkitSync({
      fetched: Array.drop(Array.take(indexed, 2), 1),
      existing: indexed,
      previousDrop: Option.map(first.guard, ({ fingerprint }) => fingerprint),
    });

    expect(first.deletions).toEqual([]);
    expect(Option.map(first.guard, ({ reason }) => reason)).toEqual(Option.some("large-drop"));
    expect(second.deletions).toEqual([
      "composio-LINEAR_B",
      "composio-LINEAR_C",
      "composio-LINEAR_D",
    ]);
    expect(different.deletions).toEqual([]);
  });
});
