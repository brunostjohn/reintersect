/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import type { CircleChatBoardRow, CircleChatStatusRow } from "@reintersect/zero";
import type { BoardSource, BoardStatusSource } from "./boardColumns";
import {
  FIXTURE_ADA,
  FIXTURE_CONTEXT,
  fixtureCard,
  fixtureStatus,
} from "@/components/circleChat/views/shared/viewTestFixtures";
import {
  BOARD_PHASES,
  boardColumns,
  boardGroups,
  boardItem,
  boardMove,
  boardStatuses,
  canDropOn,
  findBoardItem,
  moveTargets,
  openingPhase,
  phaseRows,
  showsWaitingChip,
} from "./boardColumns";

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

const STATUSES = {
  review: fixtureStatus("review", "doing", "In review", 3),
  shipping: fixtureStatus("shipping", "doing", "Shipping", 4),
  shipped: fixtureStatus("shipped", "done", "Shipped", 5),
};

const PROPOSED: BoardStatusSource = {
  ...fixtureStatus("blocked", "waiting", "Blocked on design", 6),
  state: "proposed",
};

const item = (row: BoardSource) => boardItem(row, FIXTURE_CONTEXT);

const card = (
  id: string,
  phase: BoardSource["phase"],
  status?: BoardStatusSource,
  decided = false,
) => fixtureCard({ id, phase, status, decided });

const keysOf = (groups: ReturnType<typeof boardGroups>) =>
  boardColumns(groups).map(({ key, items }) => [key, items.map((entry) => entry.card.postId)]);

describe("board sources", () => {
  it("accepts the board and statuses query rows", () => {
    const board = (row: CircleChatBoardRow): BoardSource => row;
    const status = (row: CircleChatStatusRow): BoardStatusSource => row;

    expect([board, status]).toHaveLength(2);
  });

  it("marks a card that has a Decision", () => {
    expect(item(card("designer", "decided", undefined, true)).hasDecision).toBe(true);
    expect(item(card("pricing", "agreed")).hasDecision).toBe(false);
  });

  it("collects statuses from the status set and from the cards", () => {
    const rows = [card("saml", "doing", STATUSES.review)];

    expect(boardStatuses(rows, [STATUSES.shipping])).toEqual([STATUSES.shipping, STATUSES.review]);
  });
});

describe("boardGroups", () => {
  it("lays out one column per loop phase, without Quiet", () => {
    const groups = boardGroups({ items: [], statuses: [] });

    expect(groups.map(({ phase }) => phase)).toEqual([
      "discussing",
      "waiting",
      "agreed",
      "decided",
      "doing",
      "done",
    ]);
    expect(BOARD_PHASES).not.toContain("quiet");
    expect(groups.every(({ columns }) => columns.length === 1)).toBe(true);
  });

  it("files cards under their phase, keeping query order", () => {
    const groups = boardGroups({
      items: [card("a", "waiting"), card("b", "discussing"), card("c", "waiting")].map(item),
      statuses: [],
    });

    expect(keysOf(groups)).toEqual([
      ["discussing", ["post-b"]],
      ["waiting", ["post-a", "post-c"]],
      ["agreed", []],
      ["decided", []],
      ["doing", []],
      ["done", []],
    ]);
    expect(groups.map(({ count }) => count)).toEqual([1, 2, 0, 0, 0, 0]);
  });

  it("adds a column per active circle status under its phase, ordered by position", () => {
    const groups = boardGroups({
      items: [
        card("saml", "doing", STATUSES.review),
        card("demo", "doing", STATUSES.shipping),
        card("onboarding", "doing"),
      ].map(item),
      statuses: [STATUSES.shipping, STATUSES.review, PROPOSED],
    });
    const doing = groups.find(({ phase }) => phase === "doing");

    expect(doing?.columns.map(({ key, label, items }) => [key, label, items.length])).toEqual([
      ["doing", null, 1],
      ["doing:status-review", "In review", 1],
      ["doing:status-shipping", "Shipping", 1],
    ]);
    expect(doing?.count).toBe(3);
    expect(boardColumns(groups).some(({ label }) => label === "Blocked on design")).toBe(false);
  });

  it("drops a card into its phase column when its status is inactive or pinned elsewhere", () => {
    const removed = { ...STATUSES.review, state: "removed" as const };
    const groups = boardGroups({
      items: [card("saml", "doing", removed), card("shipped", "doing", STATUSES.shipped)].map(item),
      statuses: [removed, STATUSES.shipped],
    });

    expect(findBoardItem(groups, "post-saml")?.from).toBe("doing");
    expect(findBoardItem(groups, "post-shipped")?.from).toBe("doing");
  });

  it("dedupes a status seen on cards and in the status set", () => {
    const groups = boardGroups({
      items: [card("saml", "doing", STATUSES.review)].map(item),
      statuses: boardStatuses([card("saml", "doing", STATUSES.review)], [STATUSES.review]),
    });

    expect(boardColumns(groups).filter(({ statusId }) => statusId !== null)).toHaveLength(1);
  });
});

describe("moves", () => {
  const groups = boardGroups({
    items: [card("pricing", "agreed"), card("designer", "decided", undefined, true)].map(item),
    statuses: [STATUSES.review],
  });
  const pricing = item(card("pricing", "agreed"));
  const designer = item(card("designer", "decided", undefined, true));
  const decided = { key: "decided", phase: "decided" as const, statusId: null };

  it("moves to a phase column and clears the circle status", () => {
    expect(
      boardMove({
        item: pricing,
        from: "agreed",
        to: { key: "doing", phase: "doing", statusId: null },
      }),
    ).toEqual({ postId: "post-pricing", phase: "doing", circleStatusId: null });
  });

  it("moves to a circle status column with its phase", () => {
    expect(
      boardMove({
        item: pricing,
        from: "agreed",
        to: { key: "doing:status-review", phase: "doing", statusId: "status-review" },
      }),
    ).toEqual({ postId: "post-pricing", phase: "doing", circleStatusId: "status-review" });
  });

  it("ignores a move to the column the card is already in", () => {
    expect(
      boardMove({
        item: pricing,
        from: "agreed",
        to: { key: "agreed", phase: "agreed", statusId: null },
      }),
    ).toBeNull();
  });

  it("only lets a conversation with a Decision into Decided", () => {
    expect(canDropOn(pricing, decided)).toBe(false);
    expect(boardMove({ item: pricing, from: "agreed", to: decided })).toBeNull();
    expect(canDropOn(designer, decided)).toBe(true);
  });

  it("offers every other column the card can move to", () => {
    expect(moveTargets(groups, pricing, "agreed").map(({ key }) => key)).toEqual([
      "discussing",
      "waiting",
      "doing",
      "doing:status-review",
      "done",
    ]);
    expect(moveTargets(groups, designer, "decided").map(({ key }) => key)).toContain("agreed");
  });
});

describe("openingPhase", () => {
  it("opens the phone board on the first phase with conversations", () => {
    const groups = boardGroups({ items: [card("a", "agreed")].map(item), statuses: [] });

    expect(openingPhase(groups)).toBe("agreed");
  });

  it("falls back to Discussing on an empty board", () => {
    expect(openingPhase(boardGroups({ items: [], statuses: [] }))).toBe("discussing");
  });
});

describe("phaseRows", () => {
  const shapeOf = (rows: ReturnType<typeof phaseRows>) =>
    rows.map((row) => (row.kind === "heading" ? row.key : [row.key, row.closesColumn]));

  const phase = (rows: ReadonlyArray<BoardSource>, name: BoardSource["phase"]) =>
    boardGroups({ items: rows.map(item), statuses: [STATUSES.review] }).find(
      (group) => group.phase === name,
    );

  it("lists a single column's cards without a heading", () => {
    const group = phase([card("a", "agreed"), card("b", "agreed")], "agreed");

    expect(group && shapeOf(phaseRows(group))).toEqual([
      ["post-a", false],
      ["post-b", true],
    ]);
  });

  it("heads each column with cards when a phase holds several columns", () => {
    const group = phase([card("saml", "doing", STATUSES.review), card("video", "doing")], "doing");

    expect(group && shapeOf(phaseRows(group))).toEqual([
      "heading:doing",
      ["post-video", true],
      "heading:doing:status-review",
      ["post-saml", true],
    ]);
  });

  it("skips the heading of an empty column", () => {
    const group = phase([card("video", "doing")], "doing");

    expect(group && shapeOf(phaseRows(group))).toEqual(["heading:doing", ["post-video", true]]);
  });
});

describe("showsWaitingChip", () => {
  const status = (overrides: Partial<ReturnType<typeof item>["card"]["status"]>) => ({
    ...item(card("a", "waiting")).card.status,
    ...overrides,
  });

  it("shows the chip for a conversation waiting on people or on the room", () => {
    const waiting = item(fixtureCard({ id: "a", phase: "waiting", waitingOn: [FIXTURE_ADA] }));

    expect(showsWaitingChip(waiting.card.status)).toBe(true);
    expect(showsWaitingChip(status({ waitingOn: [], waitingOnRoom: true, label: null }))).toBe(
      true,
    );
  });

  it("hides it for other phases, a labelled room wait and a wait on nobody", () => {
    expect(showsWaitingChip(item(card("b", "doing")).card.status)).toBe(false);
    expect(showsWaitingChip(status({ waitingOnRoom: true, label: "Legal" }))).toBe(false);
    expect(showsWaitingChip(status({ waitingOn: [], waitingOnRoom: false }))).toBe(false);
  });
});
