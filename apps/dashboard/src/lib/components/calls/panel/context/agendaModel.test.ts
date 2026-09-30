import type { CallAgenda, CallAgendaItem } from "$lib/components/calls/types";
import { describe, expect, it } from "vitest";
import {
  AGENDA_COVERED_HEADING_KEY,
  agendaClickKind,
  agendaRowOrder,
  agendaSections,
  hasAgenda,
  newlyCovered,
  openAgendaIds,
  stillOpenCount,
  tickingIds,
} from "./agendaModel";

const item = (id: string, coveredAt: number | null = null): CallAgendaItem => ({
  id,
  kind: "question",
  text: `Item ${id}`,
  sourceLabel: "Last call · Sep 3",
  permalink: null,
  memberId: null,
  coveredAt,
  coveredQuote: coveredAt === null ? null : "Covered.",
  coveredSeq: coveredAt === null ? null : 3,
});

const agenda = (...items: CallAgendaItem[]): CallAgenda => ({ builtAt: 1, items });

const ids = (items: readonly CallAgendaItem[]) => items.map(({ id }) => id);

describe("hasAgenda and stillOpenCount", () => {
  it("has nothing without a list or items", () => {
    expect(hasAgenda(null)).toBe(false);
    expect(hasAgenda(agenda())).toBe(false);
    expect(stillOpenCount(null)).toBe(0);
  });

  it("counts only the items the room has not covered", () => {
    expect(stillOpenCount(agenda(item("a"), item("b", 5), item("c")))).toBe(2);
  });
});

describe("agendaSections", () => {
  it("keeps open items in order and lists covered ones newest first", () => {
    const sections = agendaSections(
      agenda(item("a"), item("b", 5), item("c"), item("d", 9)),
      new Set(),
    );

    expect(ids(sections.open)).toEqual(["a", "c"]);
    expect(ids(sections.covered)).toEqual(["d", "b"]);
    expect(sections.cleared).toBe(false);
  });

  it("holds a ticking item in place until its bloom ends", () => {
    const list = agenda(item("a", 5), item("b"));

    expect(ids(agendaSections(list, new Set(["a"])).open)).toEqual(["a", "b"]);
    expect(ids(agendaSections(list, new Set()).open)).toEqual(["b"]);
  });

  it("is cleared once the last item has ticked", () => {
    const list = agenda(item("a", 5), item("b", 6));

    expect(agendaSections(list, new Set(["b"])).cleared).toBe(false);
    expect(agendaSections(list, new Set()).cleared).toBe(true);
    expect(agendaSections(agenda(), new Set()).cleared).toBe(false);
  });

  it("shows the Covered heading as soon as an item ticks, before it moves", () => {
    const list = agenda(item("a", 5), item("b"));

    expect(agendaSections(agenda(item("a"), item("b")), new Set()).hasCovered).toBe(false);
    expect(agendaSections(list, new Set(["a"])).hasCovered).toBe(true);
  });
});

describe("agendaRowOrder", () => {
  it("orders the open rows, the Covered heading, then the covered rows", () => {
    const list = agenda(item("a", 5), item("b"), item("c", 9));

    expect(agendaRowOrder(agendaSections(list, new Set()))).toEqual([
      "b",
      AGENDA_COVERED_HEADING_KEY,
      "c",
      "a",
    ]);
  });

  it("keeps a ticking row in the open run until its bloom ends", () => {
    const list = agenda(item("a", 5), item("b"));

    expect(agendaRowOrder(agendaSections(list, new Set(["a"])))).toEqual([
      "a",
      "b",
      AGENDA_COVERED_HEADING_KEY,
    ]);
  });
});

describe("tickingIds", () => {
  const list = agenda(item("a", 5), item("b"));

  const held = (seenOpen: readonly string[], settled: readonly string[] = []) => [
    ...tickingIds({ agenda: list, seenOpen: new Set(seenOpen), settled: new Set(settled) }),
  ];

  it("holds an item the viewer saw open from the very render it turns covered", () => {
    expect(held(["a", "b"])).toEqual(["a"]);
  });

  it("never ticks an item that was already covered when the viewer first saw it", () => {
    expect(held(["b"])).toEqual([]);
  });

  it("lets go once the bloom has settled", () => {
    expect(held(["a", "b"], ["a"])).toEqual([]);
  });
});

describe("openAgendaIds", () => {
  it("names only the items still open", () => {
    expect(openAgendaIds(agenda(item("a"), item("b", 5), item("c")))).toEqual(["a", "c"]);
    expect(openAgendaIds(null)).toEqual([]);
  });
});

describe("newlyCovered", () => {
  it("names the items that went from open to covered", () => {
    const before = agenda(item("a"), item("b"), item("c", 1));
    const after = agenda(item("a", 5), item("b"), item("c", 1));

    expect(newlyCovered(before, after)).toEqual(["a"]);
  });

  it("ticks nothing on the first list it sees", () => {
    expect(newlyCovered(null, agenda(item("a", 5)))).toEqual([]);
  });
});

describe("agendaClickKind", () => {
  it("names each kind for analytics", () => {
    expect((["question", "promise", "point"] as const).map(agendaClickKind)).toEqual([
      "agenda_question",
      "agenda_promise",
      "agenda_point",
    ]);
  });
});
