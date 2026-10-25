import type { PromiseSource } from "./promises";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createChatPromises } from "./promiseStore.svelte";

const VIEWER = "member-theo";
const PARTNER = "member-kai";
const NOW = new Date(2026, 9, 9, 12, 0).getTime();
const HOUR = 3_600_000;

const mocks = vi.hoisted(() => ({
  mutate: vi.fn((_mutator: string, _args: unknown) => Promise.resolve()),
}));

vi.mock("@reintersect/zero", () => ({
  mutators: {
    promise: { markDone: "promise.markDone", drop: "promise.drop", reopen: "promise.reopen" },
  },
}));

vi.mock("$lib/components/zero", () => ({
  useZeroMutation: (options: () => { readonly mutator: string }) => ({
    mutate: (args: unknown) => mocks.mutate(options().mutator, args),
  }),
}));

vi.mock("$lib/components/authGuard/context", () => ({
  useAuthContext: () => ({ memberId: "member-theo" }),
}));

const source = (overrides: Partial<PromiseSource>): PromiseSource => ({
  id: "promise-1",
  text: "Send the contract",
  dueAt: NOW + 24 * HOUR,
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

interface StoreRows {
  readonly open?: ReadonlyArray<PromiseSource>;
  readonly closed?: ReadonlyArray<PromiseSource>;
}

const storeFor = ({ open = [], closed = [] }: StoreRows) =>
  createChatPromises({
    rows: () => open,
    closedByReintersect: () => closed,
    key: "dmMessageId",
  });

describe("createChatPromises", () => {
  beforeEach(() => mocks.mutate.mockClear());

  it("keeps a promise Reintersect closed under its message", () => {
    const store = storeFor({ closed: [closedByReintersect({})] });

    expect(store.forMessage("dm-1")).toMatchObject([
      { id: "promise-1", state: "done", machine: { kind: "done" } },
    ]);
  });

  it("shows open and closed promises of one message together", () => {
    const store = storeFor({
      open: [source({ id: "promise-2", dueAt: NOW + 48 * HOUR })],
      closed: [closedByReintersect({})],
    });

    expect(store.forMessage("dm-1").map(({ id, state }) => [id, state])).toStrictEqual([
      ["promise-1", "done"],
      ["promise-2", "open"],
    ]);
  });

  it("reopens through promise.reopen with the promise's id", () => {
    const store = storeFor({ closed: [closedByReintersect({})] });
    const [closed] = store.forMessage("dm-1");

    if (closed) store.reopen(closed);

    expect(mocks.mutate).toHaveBeenCalledTimes(1);
    expect(mocks.mutate).toHaveBeenCalledWith("promise.reopen", { id: "promise-1" });
  });

  it.each([
    { who: "a person it was made to", row: {}, offered: true },
    {
      who: "the owner",
      row: { ownerMemberId: VIEWER, counterparts: [{ memberId: PARTNER }] },
      offered: true,
    },
    {
      who: "someone it was neither made by nor made to",
      row: { counterparts: [{ memberId: "member-ada" }] },
      offered: false,
    },
  ])("offers Undo to $who: $offered", ({ row, offered }) => {
    const store = storeFor({ closed: [closedByReintersect(row)] });

    expect(store.forMessage("dm-1")[0]?.canReopen).toBe(offered);
  });

  it("still marks an open promise done through promise.markDone", () => {
    const store = storeFor({ open: [source({ ownerMemberId: VIEWER })] });
    const [open] = store.forMessage("dm-1");

    if (open) store.markDone(open);

    expect(mocks.mutate).toHaveBeenCalledWith("promise.markDone", {
      id: "promise-1",
      via: "button",
    });
    expect(store.forMessage("dm-1")).toMatchObject([{ id: "promise-1", state: "done" }]);
  });
});
