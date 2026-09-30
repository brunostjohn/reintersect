import type { CallAgenda, CallAgendaItem } from "$lib/components/calls/types";
import { describe, expect, it } from "vitest";
import { newerAgenda } from "./liveAgenda";

const item = (id: string, coveredAt: number | null = null): CallAgendaItem => ({
  id,
  kind: "question",
  text: `Question ${id}`,
  sourceLabel: "Last call · Sep 3",
  permalink: null,
  memberId: null,
  coveredAt,
  coveredQuote: coveredAt === null ? null : "We covered it.",
  coveredSeq: coveredAt === null ? null : 4,
});

const agenda = (builtAt: number, items: readonly CallAgendaItem[]): CallAgenda => ({
  builtAt,
  items,
});

describe("newerAgenda", () => {
  it("takes the first list it hears", () => {
    const first = agenda(1000, [item("a")]);

    expect(newerAgenda(null, first)).toBe(first);
  });

  it("keeps the current list when nothing arrives", () => {
    const current = agenda(1000, [item("a")]);

    expect(newerAgenda(current, null)).toBe(current);
  });

  it("replaces the list with a newer build and ignores an older one", () => {
    const current = agenda(1000, [item("a")]);
    const newer = agenda(2000, [item("b")]);

    expect(newerAgenda(current, newer)).toBe(newer);
    expect(newerAgenda(newer, current)).toBe(newer);
  });

  it("takes new ticks from the same build", () => {
    const current = agenda(1000, [item("a"), item("b")]);
    const ticked = agenda(1000, [item("a", 5000), item("b")]);

    expect(newerAgenda(current, ticked)).toEqual(ticked);
  });

  it("never un-ticks an item when a stale copy of the same build arrives", () => {
    const current = agenda(1000, [item("a", 5000), item("b")]);
    const stale = agenda(1000, [item("a"), item("b", 6000)]);

    expect(newerAgenda(current, stale)?.items).toEqual([item("a", 5000), item("b", 6000)]);
  });
});
