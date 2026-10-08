/// <reference types="jest" />

import { buildAgentListEntries } from "./agentListEntries";

const at = (day: number, hour: number, minute = 0) =>
  new Date(2026, 9, day, hour, minute).getTime();

const NOW = at(7, 15, 30);

it("opens each day with a header before its first conversation", () => {
  const entries = buildAgentListEntries(
    [
      { id: "a", lastMessageAt: at(7, 14) },
      { id: "b", lastMessageAt: at(7, 9) },
      { id: "c", lastMessageAt: at(6, 18, 30) },
      { id: "d", lastMessageAt: at(6, 8) },
    ],
    NOW,
  );

  expect(entries.map((entry) => [entry.kind, entry.key])).toEqual([
    ["day", "day:a"],
    ["row", "a"],
    ["row", "b"],
    ["day", "day:c"],
    ["row", "c"],
    ["row", "d"],
  ]);
  expect(entries[0]).toMatchObject({ label: "Today", first: true });
  expect(entries[3]).toMatchObject({ label: "Yesterday", first: false });
});

it("divides only rows that follow another row from the same day", () => {
  const entries = buildAgentListEntries(
    [
      { id: "a", lastMessageAt: at(7, 14) },
      { id: "b", lastMessageAt: at(7, 9) },
      { id: "c", lastMessageAt: at(6, 18, 30) },
    ],
    NOW,
  );

  expect(
    entries.flatMap((entry) => (entry.kind === "row" ? [[entry.key, entry.divided]] : [])),
  ).toEqual([
    ["a", false],
    ["b", true],
    ["c", false],
  ]);
});

it("returns nothing for an empty list", () => {
  expect(buildAgentListEntries([], NOW)).toEqual([]);
});
