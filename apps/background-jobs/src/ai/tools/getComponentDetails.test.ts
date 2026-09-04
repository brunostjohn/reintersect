import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { GetComponentDetailsLive } from "./getComponentDetails";

describe("GetComponentDetails", () => {
  it.effect("returns the requested family with its children and never fails on unknown names", () =>
    Effect.gen(function* () {
      const result = yield* GetComponentDetailsLive({ names: ["step", "Nope"] });

      expect(result.components.map(({ name }) => name)).toEqual(["Steps"]);
      expect(result.components[0]?.children.map(({ name }) => name)).toEqual(["Step"]);
      expect(result.components[0]?.attributes).toEqual([]);
      expect(result.components[0]?.children[0]?.attributes).toEqual([
        { name: "title", description: "Short imperative step name." },
      ]);
      expect(result.unknown).toEqual(["Nope"]);
      expect(result.available).toContain("Callout");
      expect(result.compositionNotes).toContain("Container tags accept markdown children");
    }),
  );
});
