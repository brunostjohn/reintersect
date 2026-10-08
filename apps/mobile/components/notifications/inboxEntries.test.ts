/// <reference types="jest" />

import type { InboxEntry, Notification } from "./types";
import { buildInboxEntries } from "./inboxEntries";

const at = (day: number, hour: number) => new Date(2026, 9, day, hour).getTime();

const notification = (id: string, createdAt: number) =>
  ({ createdAt, id, isRead: false }) as unknown as Notification;

const shape = (entries: InboxEntry[]) =>
  entries.map((entry) => (entry.kind === "day" ? `# ${entry.label}` : entry.key));

describe("buildInboxEntries", () => {
  const now = at(2, 18);

  it("opens each day with one header and keeps rows newest first", () => {
    const entries = buildInboxEntries({
      exhausted: true,
      leading: [],
      now,
      rows: [
        notification("today-late", at(2, 16)),
        notification("today-early", at(2, 9)),
        notification("yesterday", at(1, 12)),
      ],
    });

    expect(shape(entries)).toEqual([
      "# Today",
      "today-late",
      "today-early",
      "# Yesterday",
      "yesterday",
    ]);
    expect(entries[0]).toMatchObject({ first: true, kind: "day" });
    expect(entries[3]).toMatchObject({ first: false, kind: "day" });
  });

  it("puts work-touching rows first within their own day", () => {
    const entries = buildInboxEntries({
      exhausted: true,
      leading: [notification("work", at(2, 8))],
      now,
      rows: [notification("newer", at(2, 16)), notification("yesterday", at(1, 12))],
    });

    expect(shape(entries)).toEqual(["# Today", "work", "newer", "# Yesterday", "yesterday"]);
  });

  it("holds back work rows older than the loaded page until the list is exhausted", () => {
    const options = {
      leading: [notification("old-work", at(1, 8))],
      now,
      rows: [notification("today", at(2, 16))],
    };

    expect(shape(buildInboxEntries({ ...options, exhausted: false }))).toEqual([
      "# Today",
      "today",
    ]);
    expect(shape(buildInboxEntries({ ...options, exhausted: true }))).toEqual([
      "# Today",
      "today",
      "# Yesterday",
      "old-work",
    ]);
  });
});
