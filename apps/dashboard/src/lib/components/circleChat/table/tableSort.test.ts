import type { CircleChatConversationRow } from "@reintersect/zero";
import type { TableSource } from "./tableRows";
import { Array, Option, Order } from "effect";
import { describe, expect, expectTypeOf, it } from "vitest";
import {
  STORY_ADA,
  STORY_KAI,
  STORY_MIRA,
  STORY_THEO,
  storyCard,
} from "$lib/components/circleChat/board/boardStoryFixtures";
import { tableItem } from "./tableRows";
import { sortsDescendingFirst, TABLE_ORDERS, tableServerOrder } from "./tableSort";

const CONTEXT = { viewerId: "member-theo", teamSlug: "launch" };

const ITEMS = [
  storyCard({
    id: "pricing",
    title: "Drop the annual toggle",
    phase: "agreed",
    whereStands: null,
    people: [STORY_ADA, STORY_THEO],
    minutes: 60,
    messages: 4,
  }),
  storyCard({
    id: "typing",
    title: "typing indicators",
    phase: "waiting",
    whereStands: null,
    people: [STORY_MIRA, STORY_KAI, STORY_ADA],
    waitingOn: [STORY_KAI],
    minutes: 10,
    messages: 7,
  }),
  storyCard({
    id: "designer",
    title: "Second designer",
    phase: "decided",
    whereStands: null,
    people: [STORY_ADA],
    minutes: 600,
    messages: 31,
  }),
].map((row) => tableItem(row, CONTEXT));

const sortedIds = (order: Order.Order<(typeof ITEMS)[number]>) =>
  Array.map(Array.sort(ITEMS, order), ({ card }) => card.postId);

describe("table sources", () => {
  it("accepts the conversations query rows", () => {
    expectTypeOf<CircleChatConversationRow>().toMatchTypeOf<TableSource>();
  });

  it("reads the Decision title when the row carries one", () => {
    const row = storyCard({
      id: "designer",
      title: "Second designer",
      phase: "decided",
      whereStands: null,
      people: [STORY_ADA],
      minutes: 1,
      messages: 1,
    });
    const withDecision: TableSource = {
      ...row,
      post: row.post && {
        ...row.post,
        currentDecision: { id: "decision-designer", titleText: " Hire a senior designer " },
      },
    };

    expect(tableItem(withDecision, CONTEXT)).toMatchObject({
      hasDecision: true,
      decisionTitle: "Hire a senior designer",
    });
    expect(tableItem(row, CONTEXT)).toMatchObject({ hasDecision: true, decisionTitle: null });
  });
});

describe("TABLE_ORDERS", () => {
  it("sorts titles without caring about case", () => {
    expect(sortedIds(TABLE_ORDERS.title)).toEqual(["post-pricing", "post-designer", "post-typing"]);
  });

  it("sorts phases in loop order", () => {
    expect(sortedIds(TABLE_ORDERS.phase)).toEqual(["post-typing", "post-pricing", "post-designer"]);
  });

  it("sorts by activity, message count and people", () => {
    expect(sortedIds(Order.reverse(TABLE_ORDERS.lastActivity))).toEqual([
      "post-typing",
      "post-pricing",
      "post-designer",
    ]);
    expect(sortedIds(TABLE_ORDERS.messages)).toEqual([
      "post-pricing",
      "post-typing",
      "post-designer",
    ]);
    expect(sortedIds(Order.reverse(TABLE_ORDERS.people))[0]).toBe("post-typing");
  });

  it("puts conversations nobody waits on last", () => {
    expect(sortedIds(TABLE_ORDERS.waitingOn)[0]).toBe("post-typing");
  });

  it("puts conversations with a Decision last when ascending", () => {
    expect(sortedIds(TABLE_ORDERS.decision).at(-1)).toBe("post-designer");
  });
});

describe("sort direction", () => {
  it("sorts numbers and times newest or largest first, text A to Z", () => {
    expect(sortsDescendingFirst("lastActivity")).toBe(true);
    expect(sortsDescendingFirst("messages")).toBe(true);
    expect(sortsDescendingFirst("title")).toBe(false);
    expect(sortsDescendingFirst("waitingOn")).toBe(false);
  });
});

describe("server order", () => {
  it("pages last activity with no sort argument, newest or oldest first", () => {
    expect(tableServerOrder([])).toStrictEqual(Option.some({ sortArgs: {}, listDir: "backward" }));
    expect(tableServerOrder([{ id: "lastActivity", desc: true }])).toStrictEqual(
      Option.some({ sortArgs: {}, listDir: "backward" }),
    );
    expect(tableServerOrder([{ id: "lastActivity", desc: false }])).toStrictEqual(
      Option.some({ sortArgs: {}, listDir: "forward" }),
    );
  });

  it("pages titles by title text in either direction", () => {
    expect(tableServerOrder([{ id: "title", desc: false }])).toStrictEqual(
      Option.some({ sortArgs: { sort: "titleText" }, listDir: "forward" }),
    );
    expect(tableServerOrder([{ id: "title", desc: true }])).toStrictEqual(
      Option.some({ sortArgs: { sort: "titleText" }, listDir: "backward" }),
    );
  });

  it("leaves columns only the browser can compute to the capped fallback", () => {
    for (const id of ["status", "phase", "waitingOn", "people", "messages", "decision"]) {
      expect(tableServerOrder([{ id, desc: true }])).toStrictEqual(Option.none());
    }
  });
});
