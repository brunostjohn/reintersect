/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { ChatRow } from "@/components/chat/model/types";
import type { ChatRowState } from "./chatRowStore";
import { createChatRowStore } from "./chatRowStore";

jest.mock("@/components/chat/model/chatGrouping", () => ({
  chatRowKey: (row: { kind: string; messageId?: string; entryId?: string }) =>
    row.kind === "message" ? row.messageId : row.entryId,
}));

const message = (messageId: string) => ({ kind: "message", messageId }) as unknown as ChatRow;

const callbacks = {} as ChatRowState["callbacks"];

const baseState = (overrides: Partial<ChatRowState> = {}): ChatRowState => ({
  callbacks,
  replyTargetId: null,
  flash: null,
  inputsOf: () => [],
  ...overrides,
});

const placement = { listKey: "row-1", isFirstUnread: false };

describe("createChatRowStore", () => {
  it("returns the same snapshot until the store changes", () => {
    const store = createChatRowStore(baseState());
    const row = message("row-1");

    expect(store.snapshotOf(row, placement)).toBe(store.snapshotOf(row, placement));
  });

  it("keeps a row's snapshot when a change does not touch it", () => {
    const store = createChatRowStore(baseState());
    const row = message("row-1");
    const before = store.snapshotOf(row, placement);

    store.set(baseState({ replyTargetId: "row-2", slots: {} }));

    expect(store.snapshotOf(row, placement)).toBe(before);
  });

  it("narrows the reply target and flash to the row they belong to", () => {
    const flash = { key: "row-1", id: 1, kind: "permalink" } as const;
    const store = createChatRowStore(baseState({ replyTargetId: "row-1", flash }));

    expect(store.snapshotOf(message("row-1"), placement)).toMatchObject({
      replyTargetId: "row-1",
      flash,
    });
    expect(store.snapshotOf(message("row-2"), { ...placement, listKey: "row-2" })).toMatchObject({
      replyTargetId: null,
      flash: null,
    });
  });

  it("re-derives when the row's own inputs change and notifies subscribers", () => {
    const store = createChatRowStore(baseState({ inputsOf: () => [false] }));
    const row = message("row-1");
    const before = store.snapshotOf(row, placement);
    const listener = jest.fn();

    store.subscribe(listener);
    store.set(baseState({ inputsOf: () => [true] }));

    expect(listener).toHaveBeenCalledTimes(1);
    expect(store.snapshotOf(row, placement)).not.toBe(before);
  });

  it("reads marks and the first unread key by the list key", () => {
    const store = createChatRowStore(
      baseState({ marks: new Map([["row-1", "label"]]), firstUnreadKey: "row-1" }),
    );

    expect(store.snapshotOf(message("row-1"), placement)).toMatchObject({
      mark: "label",
      isFirstUnread: true,
    });
  });
});
