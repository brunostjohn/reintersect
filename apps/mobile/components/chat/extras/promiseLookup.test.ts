/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import type { ChatPromise, PromiseSource } from "@/components/chat/model/promises";
import { promiseLabel } from "./promiseLabels";
import { chatPromises, promisesByMessage, withClosedPromises } from "./promiseLookup";

jest.mock("@reintersect/effect/schema", () =>
  jest.requireActual("../model/jestMocks").effectSchemaMock(),
);
jest.mock("@reintersect/tiptap/isomorphic", () =>
  jest.requireActual("../model/jestMocks").tiptapIsomorphicMock(),
);
jest.mock("@reintersect/tiptap/isomorphic/validators", () =>
  jest.requireActual("../model/jestMocks").tiptapValidatorsMock(),
);

const VIEWER = "member-theo";
const PARTNER = "member-kai";
const NOW = new Date(2026, 9, 9, 12, 0).getTime();
const HOUR = 3_600_000;

const day = (date: number, hour = 9) => new Date(2026, 9, date, hour, 0).getTime();

const source = (overrides: Partial<PromiseSource>): PromiseSource => ({
  id: "promise-1",
  text: "Send the contract",
  dueAt: null,
  ownerMemberId: PARTNER,
  dmMessageId: "dm-1",
  chatMessageId: null,
  status: "open",
  statusChangedAt: null,
  statusChangedById: null,
  closedEvidenceMessageId: null,
  closedEvidenceSource: null,
  closedKind: null,
  movedFromDueAt: null,
  movedAt: null,
  counterparts: [{ memberId: VIEWER }],
  owner: { id: PARTNER, user: { firstName: "Kai", lastName: "Brennan" } },
  probable: false,
  ...overrides,
});

const closedByReintersect = (overrides: Partial<PromiseSource>) =>
  source({
    status: "done",
    statusChangedAt: NOW - HOUR,
    statusChangedById: "reintersect",
    ...overrides,
  });

const promise = (overrides: Partial<ChatPromise>): ChatPromise => ({
  id: "promise-1",
  messageId: "dm-1",
  text: "Send the contract",
  dueAt: null,
  ownerName: "Kai",
  own: false,
  state: "open",
  machine: null,
  canReopen: false,
  probable: false,
  ...overrides,
});

describe("promisesByMessage", () => {
  it("groups promises under the message they came from", () => {
    const lookup = promisesByMessage({
      rows: [
        source({ id: "p1", dmMessageId: "dm-1" }),
        source({ id: "p2", dmMessageId: "dm-2", ownerMemberId: VIEWER, owner: undefined }),
        source({ id: "p3", dmMessageId: "dm-1" }),
      ],
      key: "dmMessageId",
      viewerId: VIEWER,
    });

    expect(lookup.get("dm-1")?.map(({ id }) => id)).toStrictEqual(["p1", "p3"]);
    expect(lookup.get("dm-2")).toStrictEqual([
      {
        id: "p2",
        messageId: "dm-2",
        text: "Send the contract",
        dueAt: null,
        ownerName: "Member",
        own: true,
        state: "open",
        machine: null,
        canReopen: true,
        probable: false,
      },
    ]);
    expect(lookup.get("dm-3")).toBeUndefined();
  });

  it("carries the probable flag from a guessed voice onto the chip", () => {
    const lookup = promisesByMessage({
      rows: [source({ probable: true })],
      key: "dmMessageId",
      viewerId: VIEWER,
    });

    expect(lookup.get("dm-1")?.[0]?.probable).toBe(true);
  });

  it("names the owner by first name and knows which are yours", () => {
    const lookup = promisesByMessage({
      rows: [source({})],
      key: "dmMessageId",
      viewerId: VIEWER,
    });

    expect(lookup.get("dm-1")).toMatchObject([{ ownerName: "Kai", own: false }]);
  });

  it("keys circle chat promises by the circle message and skips the rest", () => {
    const lookup = promisesByMessage({
      rows: [
        source({ id: "p1", dmMessageId: null, chatMessageId: "comment-1" }),
        source({ id: "p2", dmMessageId: "dm-1", chatMessageId: null }),
      ],
      key: "chatMessageId",
      viewerId: VIEWER,
    });

    expect([...lookup.keys()]).toStrictEqual(["comment-1"]);
  });
});

describe("withClosedPromises", () => {
  const open = promisesByMessage({
    rows: [source({ id: "p1" }), source({ id: "p2", dmMessageId: "dm-2" })],
    key: "dmMessageId",
    viewerId: VIEWER,
  });

  it("returns the open lookup untouched when nothing was closed here", () => {
    expect(withClosedPromises(open, [])).toBe(open);
  });

  it("keeps a promise you just closed on its message after the query drops it", () => {
    const merged = withClosedPromises(open, [
      promise({ id: "p9", messageId: "dm-2", state: "done" }),
    ]);

    expect(merged.get("dm-2")?.map(({ id, state }) => [id, state])).toStrictEqual([
      ["p2", "open"],
      ["p9", "done"],
    ]);
    expect(merged.get("dm-1")?.map(({ id }) => id)).toStrictEqual(["p1"]);
  });

  it("shows the closed state over a row the query still returns", () => {
    const merged = withClosedPromises(open, [promise({ id: "p1", state: "dropped" })]);

    expect(merged.get("dm-1")).toMatchObject([{ id: "p1", state: "dropped" }]);
  });

  it("keeps a promise where it was once Reintersect closes it", () => {
    const rows = [
      source({ id: "p1", dueAt: day(10) }),
      source({ id: "p2", dueAt: day(12) }),
      source({ id: "p3", dueAt: day(14) }),
    ];
    const before = promisesByMessage({ rows, key: "dmMessageId", viewerId: VIEWER });
    const after = withClosedPromises(
      promisesByMessage({
        rows: rows.filter(({ id }) => id !== "p2"),
        key: "dmMessageId",
        viewerId: VIEWER,
      }),
      chatPromises({
        rows: [closedByReintersect({ id: "p2", dueAt: day(12) })],
        key: "dmMessageId",
        viewerId: VIEWER,
      }),
    );

    expect(before.get("dm-1")?.map(({ id }) => id)).toStrictEqual(["p1", "p2", "p3"]);
    expect(after.get("dm-1")?.map(({ id, state }) => [id, state])).toStrictEqual([
      ["p1", "open"],
      ["p2", "done"],
      ["p3", "open"],
    ]);
  });

  it("shows a promise once when two closed lists carry it", () => {
    const merged = withClosedPromises(open, [
      promise({ id: "p1", state: "done" }),
      promise({ id: "p1", state: "dropped" }),
    ]);

    expect(merged.get("dm-1")?.map(({ id, state }) => [id, state])).toStrictEqual([["p1", "done"]]);
  });
});

describe("promises Reintersect closed", () => {
  const chipOf = (row: PromiseSource) =>
    chatPromises({ rows: [row], key: "dmMessageId", viewerId: VIEWER })[0];

  it("keeps one Reintersect marked done under its message, saying so", () => {
    const chip = chipOf(closedByReintersect({}));

    expect(chip).toMatchObject({
      messageId: "dm-1",
      state: "done",
      machine: { kind: "done", at: NOW - HOUR, cited: null },
    });
    expect(chip && promiseLabel(chip, NOW)).toBe("Reintersect marked this done");
  });

  it("says Reintersect removed one it judged was never a promise", () => {
    const chip = chipOf(closedByReintersect({ status: "dropped", closedKind: "joke" }));

    expect(chip).toMatchObject({ state: "dropped", machine: { kind: "removed", reason: "joke" } });
    expect(chip && promiseLabel(chip, NOW)).toBe("Reintersect removed this");
  });

  it("leaves one a person closed as Done or Dropped", () => {
    const chip = chipOf(closedByReintersect({ statusChangedById: PARTNER }));

    expect(chip).toMatchObject({ state: "done", machine: null });
    expect(chip && promiseLabel(chip, NOW)).toBe("Done");
  });

  it.each([
    { who: "the owner", row: { ownerMemberId: VIEWER, counterparts: [{ memberId: PARTNER }] } },
    { who: "a person it was made to", row: {} },
  ])("lets $who reopen it", ({ row }) => {
    expect(chipOf(closedByReintersect(row))?.canReopen).toBe(true);
  });

  it("offers no Undo to someone it was neither made by nor made to", () => {
    const chip = chipOf(closedByReintersect({ counterparts: [{ memberId: "member-ada" }] }));

    expect(chip?.canReopen).toBe(false);
  });
});
