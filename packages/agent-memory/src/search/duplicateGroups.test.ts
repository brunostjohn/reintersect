import type { MemoryDuplicateRow } from "./duplicateGroups";
import { describe, expect, it } from "vitest";
import { duplicateGroups } from "./duplicateGroups";

const CREATED_AT = new Date("2026-09-01T09:00:00.000Z");

const row = (
  id: string,
  text: string,
  overrides: Partial<MemoryDuplicateRow> = {},
): MemoryDuplicateRow => ({
  id,
  kind: "knowledge",
  text,
  salience: "useful",
  createdAt: CREATED_AT,
  ...overrides,
});

const idsOf = (groups: ReadonlyArray<{ readonly memories: ReadonlyArray<MemoryDuplicateRow> }>) =>
  groups.map(({ memories }) => memories.map(({ id }) => id).sort());

const OPTIONS = { maxGroups: 200, threshold: 0.5 };

describe("duplicateGroups", () => {
  it("groups memories that repeat the same fact and leaves a lone memory out", () => {
    const groups = duplicateGroups({
      ...OPTIONS,
      rows: [
        row("a", "The billing service runs on Railway."),
        row("b", "The billing service runs on Railway today."),
        row("c", "Mara reviews the onboarding copy."),
      ],
    });

    expect(idsOf(groups)).toStrictEqual([["a", "b"]]);
  });

  it("joins a chain of similar memories into one group", () => {
    const groups = duplicateGroups({
      ...OPTIONS,
      rows: [
        row("a", "Zero replicas rebuild after a schema change."),
        row("b", "Zero replicas rebuild after a schema change every time."),
        row("c", "Zero replicas rebuild after a schema change every single time."),
      ],
    });

    expect(idsOf(groups)).toStrictEqual([["a", "b", "c"]]);
  });

  it("never groups memories of different kinds", () => {
    const groups = duplicateGroups({
      ...OPTIONS,
      rows: [
        row("a", "The billing service runs on Railway."),
        row("b", "The billing service runs on Railway.", { kind: "decision" }),
      ],
    });

    expect(groups).toStrictEqual([]);
  });

  it("leaves memories that share too few words apart", () => {
    const groups = duplicateGroups({
      ...OPTIONS,
      rows: [
        row("a", "The billing service runs on Railway."),
        row("b", "Bruno prefers the command before the explanation."),
      ],
    });

    expect(groups).toStrictEqual([]);
  });

  it("orders groups by size and caps how many come back", () => {
    const groups = duplicateGroups({
      maxGroups: 1,
      threshold: 0.5,
      rows: [
        row("a", "The billing service runs on Railway."),
        row("b", "The billing service runs on Railway today."),
        row("c", "Meilisearch holds the memories index."),
        row("d", "Meilisearch holds the memories index now."),
        row("e", "Meilisearch holds the memories index right now."),
      ],
    });

    expect(idsOf(groups)).toStrictEqual([["c", "d", "e"]]);
  });

  it("orders the memories of a group newest first", () => {
    const groups = duplicateGroups({
      ...OPTIONS,
      rows: [
        row("a", "The billing service runs on Railway."),
        row("b", "The billing service runs on Railway today.", {
          createdAt: new Date("2026-09-10T09:00:00.000Z"),
        }),
      ],
    });

    expect(groups[0]?.memories.map(({ id }) => id)).toStrictEqual(["b", "a"]);
  });

  it("returns nothing when no group is allowed", () => {
    const groups = duplicateGroups({
      maxGroups: 0,
      threshold: 0.5,
      rows: [
        row("a", "The billing service runs on Railway."),
        row("b", "The billing service runs on Railway today."),
      ],
    });

    expect(groups).toStrictEqual([]);
  });
});
