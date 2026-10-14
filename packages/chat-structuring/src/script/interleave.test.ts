import { Array, Either } from "effect";
import { describe, expect, it } from "vitest";
import { ACKS_AND_TURN_TAKING, RUN_TO_DONE } from "#corpus/index";
import { buildScript } from "./define.ts";
import { type InterleaveOptions, interleave } from "./interleave.ts";
import { goldLabels, scriptMessages } from "./timeline.ts";
import { scriptIssues } from "./validation.ts";

const ACKS = Either.getOrThrow(buildScript(ACKS_AND_TURN_TAKING));

const RUN = Either.getOrThrow(buildScript(RUN_TO_DONE));

const options = (seed: number): InterleaveOptions => ({
  id: "mixed",
  title: "Mixed",
  description: "Two corpus scripts interleaved in one circle.",
  seed,
  startAt: "2026-10-08T10:00:00.000Z",
  circle: { id: "everyone", name: "Everyone", source: "native" },
  threads: [ACKS, RUN],
  spreadMs: 30_000,
  smalltalk: { lines: ["lol", "brb", "morning"], count: 5 },
});

describe("interleave", () => {
  it("is deterministic for a seed", () => {
    expect(interleave(options(42))).toEqual(interleave(options(42)));
    expect(interleave(options(42))).not.toEqual(interleave(options(43)));
  });

  it("produces a valid script with every message filed to its namespaced gold", () => {
    const mixed = interleave(options(42));
    const labels = goldLabels(mixed);

    expect(scriptIssues(mixed)).toEqual([]);
    expect(labels.get("acks-and-turn-taking.a01")).toBe("acks-and-turn-taking.reactions-migration");
    expect(labels.get("run-to-done.r04")).toBe("smalltalk");
    expect(labels.get("smalltalk-1")).toBe("smalltalk");
    expect(scriptMessages(mixed)).toHaveLength(60 + 50 + 5);
  });

  it("keeps each thread in its original order", () => {
    const mixed = interleave(options(7));
    const fromRun = Array.filter(scriptMessages(mixed), ({ id }) => id.startsWith("run-to-done."));

    expect(Array.map(fromRun, ({ id }) => id)).toEqual(
      Array.map(scriptMessages(RUN), ({ id }) => `run-to-done.${id}`),
    );
  });

  it("overlaps the threads instead of playing them back to back", () => {
    const mixed = interleave(options(42));
    const owners = Array.map(scriptMessages(mixed), ({ id }) => id.split(".")[0]);
    const switches = Array.filter(Array.zip(owners, Array.drop(owners, 1)), ([a, b]) => a !== b);

    expect(switches.length).toBeGreaterThan(4);
  });
});
