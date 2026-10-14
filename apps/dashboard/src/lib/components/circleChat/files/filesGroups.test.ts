import type { FileItem, FileSource } from "./filesModel";
import { Array } from "effect";
import { describe, expect, it } from "vitest";
import { memberRow } from "$lib/story/chatPlayground/chatRowFixtures";
import { filesGroupOf, groupStart } from "./filesGroups";
import { fileItem } from "./filesModel";

const CONTEXT = { viewerId: "member-theo", teamSlug: "launch" };

const NOW = new Date(2026, 9, 10, 15, 0).getTime();

const HOUR_MS = 60 * 60 * 1000;

const DAY_MS = 24 * HOUR_MS;

interface FileOptions {
  readonly id: string;
  readonly ago: number;
  readonly person?: "ada" | "kai";
  readonly postId?: string | null;
}

const file = ({ id, ago, person = "ada", postId = "post-pricing" }: FileOptions): FileItem => {
  const source: FileSource = {
    id,
    fileName: `${id}.pdf`,
    mimeType: "application/pdf",
    fileSize: 2048,
    objectUrl: `uploads/${id}.pdf`,
    width: null,
    height: null,
    blurhash: null,
    pageCount: null,
    renderedPageCount: 0,
    imageAnimated: null,
    createdAt: NOW - ago,
    memberId: `member-${person}`,
    member: memberRow({
      id: person,
      name: person === "ada" ? "Ada Okafor" : "Kai Brennan",
      kind: "member",
    }),
    comment: {
      id: `comment-${id}`,
      postId,
      post: { card: { titleText: "Pricing page", titleSource: "person" } },
    },
  };

  return fileItem(source, CONTEXT);
};

const ITEMS = [
  file({ id: "hero", ago: HOUR_MS }),
  file({ id: "plan", ago: 2 * HOUR_MS, person: "kai" }),
  file({ id: "dpa", ago: DAY_MS, postId: null }),
  file({ id: "deck", ago: 3 * DAY_MS, person: "kai" }),
  file({ id: "sheet", ago: 40 * DAY_MS }),
];

const keysBy = (grouping: "date" | "conversation" | "person") =>
  Array.map(ITEMS, (item) => filesGroupOf(item, { grouping, now: NOW }).key);

describe("filesGroupOf", () => {
  it("groups by recency, then by month", () => {
    expect(keysBy("date")).toStrictEqual([
      "day:today",
      "day:today",
      "day:yesterday",
      "day:week",
      "month:2026-8",
    ]);
  });

  it("groups by conversation, with files from the chat itself together", () => {
    expect(keysBy("conversation")).toStrictEqual([
      "place:post-pricing",
      "place:post-pricing",
      "place:chat",
      "place:post-pricing",
      "place:post-pricing",
    ]);
  });

  it("groups by who shared it", () => {
    const [, plan] = ITEMS;

    expect(keysBy("person")).toStrictEqual([
      "person:member-ada",
      "person:member-kai",
      "person:member-ada",
      "person:member-kai",
      "person:member-ada",
    ]);
    expect(
      plan === undefined ? undefined : filesGroupOf(plan, { grouping: "person", now: NOW }),
    ).toMatchObject({ heading: { kind: "person", person: { name: "Kai Brennan" } } });
  });
});

describe("groupStart", () => {
  const today = { key: "day:today", heading: { kind: "day", day: "today" } } as const;
  const week = { key: "day:week", heading: { kind: "day", day: "week" } } as const;

  it("opens a group at the start of the list without a gap above it", () => {
    expect(groupStart(today, undefined)).toStrictEqual({ starts: true, first: true });
  });

  it("opens a group where the previous loaded row is in another group", () => {
    expect(groupStart(week, today)).toStrictEqual({ starts: true, first: false });
    expect(groupStart(today, today)).toStrictEqual({ starts: false, first: false });
  });

  it("holds the heading back while the row above hasn't loaded", () => {
    expect(groupStart(today, null)).toStrictEqual({ starts: false, first: false });
  });
});
