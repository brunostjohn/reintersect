/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import type { CircleChatConversationRow } from "@reintersect/zero";
import type { TableSource } from "./tableItem";
import { Array, Option, Order } from "effect";
import { memberIdOf } from "@/components/chat/model/chatRowFixtures";
import {
  FIXTURE_ADA,
  FIXTURE_THEO,
  fixtureCard,
} from "@/components/circleChat/views/shared/viewTestFixtures";
import { tableItem } from "./tableItem";
import {
  DEFAULT_TABLE_SORT,
  nextTableSort,
  sortsDescendingFirst,
  sortTableItems,
  TABLE_COLUMN_IDS,
  TABLE_ORDERS,
  tableColumns,
  tableServerOrder,
} from "./tableSort";

jest.mock("@reintersect/effect/schema", () =>
  jest.requireActual("@/components/chat/model/jestMocks").effectSchemaMock(),
);
jest.mock("@reintersect/zero/helpers", () =>
  jest.requireActual("@/components/chat/model/jestMocks").zeroHelpersMock(),
);
jest.mock("@reintersect/tiptap/isomorphic", () =>
  jest.requireActual("@/components/chat/model/jestMocks").tiptapIsomorphicMock(),
);
jest.mock("@reintersect/tiptap/isomorphic/validators", () =>
  jest.requireActual("@/components/chat/model/jestMocks").tiptapValidatorsMock(),
);

const KAI = { id: "kai", name: "Kai Brennan", kind: "member" as const };
const MIRA = { id: "mira", name: "Mira Santos", kind: "member" as const };
const CONTEXT = { viewerId: memberIdOf(FIXTURE_THEO.id), teamSlug: "launch" };

const ITEMS = Array.map(
  [
    fixtureCard({
      id: "pricing",
      title: "Drop the annual toggle",
      phase: "agreed",
      people: [FIXTURE_ADA, FIXTURE_THEO],
      minutes: 60,
      messages: 4,
    }),
    fixtureCard({
      id: "typing",
      title: "typing indicators",
      phase: "waiting",
      people: [MIRA, KAI, FIXTURE_ADA],
      waitingOn: [KAI],
      minutes: 10,
      messages: 7,
    }),
    fixtureCard({
      id: "designer",
      title: "Second designer",
      phase: "decided",
      people: [FIXTURE_ADA],
      minutes: 600,
      messages: 31,
      decided: true,
    }),
  ],
  (row) => tableItem(row, CONTEXT),
);

const sortedIds = (order: Order.Order<(typeof ITEMS)[number]>) =>
  Array.map(Array.sort(ITEMS, order), ({ card }) => card.postId);

describe("table sources", () => {
  it("accepts the conversations query rows", () => {
    const source = (row: CircleChatConversationRow): TableSource => row;

    expect(source).toBeDefined();
  });

  it("reads the Decision title when the row carries one", () => {
    const row = fixtureCard({ id: "designer", phase: "decided", decided: true });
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

describe("sortTableItems", () => {
  it("applies the column order in the picked direction", () => {
    const ids = (sort: Parameters<typeof sortTableItems>[1]) =>
      Array.map(sortTableItems(ITEMS, sort), ({ card }) => card.postId);

    expect(ids({ id: "messages", desc: true })).toEqual([
      "post-designer",
      "post-typing",
      "post-pricing",
    ]);
    expect(ids({ id: "messages", desc: false })).toEqual([
      "post-pricing",
      "post-typing",
      "post-designer",
    ]);
  });
});

describe("sort direction", () => {
  it("sorts numbers and times newest or largest first, text A to Z", () => {
    expect(sortsDescendingFirst("lastActivity")).toBe(true);
    expect(sortsDescendingFirst("messages")).toBe(true);
    expect(sortsDescendingFirst("title")).toBe(false);
    expect(sortsDescendingFirst("waitingOn")).toBe(false);
  });

  it("flips the current column and starts a new column in its natural direction", () => {
    expect(nextTableSort(DEFAULT_TABLE_SORT, "lastActivity")).toEqual({
      id: "lastActivity",
      desc: false,
    });
    expect(nextTableSort(DEFAULT_TABLE_SORT, "title")).toEqual({ id: "title", desc: false });
    expect(nextTableSort({ id: "title", desc: false }, "messages")).toEqual({
      id: "messages",
      desc: true,
    });
  });
});

describe("server order", () => {
  it("pages last activity with no sort argument, newest or oldest first", () => {
    expect(tableServerOrder(DEFAULT_TABLE_SORT)).toStrictEqual(
      Option.some({ sortArgs: {}, listDir: "backward" }),
    );
    expect(tableServerOrder({ id: "lastActivity", desc: false })).toStrictEqual(
      Option.some({ sortArgs: {}, listDir: "forward" }),
    );
  });

  it("pages titles by title text in either direction", () => {
    expect(tableServerOrder({ id: "title", desc: false })).toStrictEqual(
      Option.some({ sortArgs: { sort: "titleText" }, listDir: "forward" }),
    );
    expect(tableServerOrder({ id: "title", desc: true })).toStrictEqual(
      Option.some({ sortArgs: { sort: "titleText" }, listDir: "backward" }),
    );
  });

  it("leaves columns only the phone can compute to the capped fallback", () => {
    for (const id of ["status", "phase", "waitingOn", "people", "messages", "decision"] as const) {
      expect(tableServerOrder({ id, desc: true })).toStrictEqual(Option.none());
    }
  });
});

describe("tableColumns", () => {
  it("hides Phase for a circle on the default statuses", () => {
    expect(tableColumns([])).not.toContain("phase");
    expect(tableColumns([])).toHaveLength(TABLE_COLUMN_IDS.length - 1);
  });

  it("hides Phase while every status reads as its phase", () => {
    const columns = tableColumns([
      { phase: "doing", label: " doing ", state: "active" },
      { phase: "waiting", label: null, state: "active" },
    ]);

    expect(columns).not.toContain("phase");
  });

  it("shows Phase once the circle has a custom or renamed status", () => {
    expect(tableColumns([{ phase: "doing", label: "In review", state: "active" }])).toEqual(
      TABLE_COLUMN_IDS,
    );
  });

  it("ignores statuses that are only proposed or were removed", () => {
    const columns = tableColumns([
      { phase: "doing", label: "In review", state: "proposed" },
      { phase: "done", label: "Shipped", state: "removed" },
    ]);

    expect(columns).not.toContain("phase");
  });
});
