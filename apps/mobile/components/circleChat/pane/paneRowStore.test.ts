/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { CircleChatPaneEventRow } from "@reintersect/zero";
import type { ChatExtrasRowData } from "@/components/chat/extras/useChatExtrasState";
import type { ChatMessageRow } from "@/components/chat/model/types";
import type { PaneRowState } from "./paneRowStore";
import { createPaneRowStore } from "./paneRowStore";

const reply = (replyId: string) =>
  ({
    id: `event-${replyId}`,
    kind: "reply",
    replyId,
    sortPath: replyId,
  }) as unknown as CircleChatPaneEventRow;

const decision = (id: string) =>
  ({
    id,
    kind: "postResolved",
    replyId: null,
    sortPath: id,
    decisionId: "decision-1",
  }) as unknown as CircleChatPaneEventRow;

const messages = new Map<string, ChatMessageRow>();

const messageOf = (event: CircleChatPaneEventRow) => {
  if (event.replyId === null) return null;

  const cached = messages.get(event.replyId);
  if (cached !== undefined) return cached;

  const message = {
    kind: "message",
    messageId: event.replyId,
    hint: event.replyId === "hinted" ? { kind: "reply" } : null,
  } as unknown as ChatMessageRow;

  messages.set(event.replyId, message);

  return message;
};

const NO_EXTRAS = {
  followUps: new Map(),
  promises: new Map(),
  now: 0,
} as unknown as ChatExtrasRowData;

const baseState = (overrides: Partial<PaneRowState> = {}): PaneRowState => ({
  teamId: "team-1",
  postId: "post-1",
  history: [],
  opening: null,
  decision: null,
  agreement: null,
  replyTargetId: null,
  flash: null,
  headPresent: true,
  endProven: true,
  slots: {},
  dismissedHints: [],
  extras: NO_EXTRAS,
  messageOf,
  ...overrides,
});

const first = reply("first");
const middle = reply("middle");
const last = reply("last");

const at = {
  first: { previous: undefined, next: middle },
  middle: { previous: first, next: last },
  last: { previous: middle, next: undefined },
};

describe("createPaneRowStore", () => {
  it("returns the same snapshot until the store changes", () => {
    const store = createPaneRowStore(baseState());

    expect(store.snapshotOf(middle, at.middle)).toBe(store.snapshotOf(middle, at.middle));
  });

  it("keeps a row's snapshot when a change does not touch it", () => {
    const store = createPaneRowStore(baseState());
    const before = store.snapshotOf(middle, at.middle);

    store.set(
      baseState({
        replyTargetId: "last",
        flash: { key: "first", id: 1, kind: "navigation" },
        slots: {},
        dismissedHints: ["first"],
        extras: { ...NO_EXTRAS, now: 5 },
      }),
    );

    expect(store.snapshotOf(middle, at.middle)).toBe(before);
  });

  it("narrows the reply target and the flash to their rows", () => {
    const flash = { key: "middle", id: 1, kind: "permalink" } as const;
    const store = createPaneRowStore(baseState({ replyTargetId: "last", flash }));

    expect(store.snapshotOf(middle, at.middle)).toMatchObject({ flash, replyTarget: false });
    expect(store.snapshotOf(last, at.last)).toMatchObject({ flash: null, replyTarget: true });
  });

  it("marks unknown edges with null and known edges with undefined", () => {
    const store = createPaneRowStore(baseState({ headPresent: false }));

    expect(store.snapshotOf(first, at.first)).toMatchObject({ before: null, after: middle });

    store.set(baseState({ endProven: false }));

    expect(store.snapshotOf(first, at.first)).toMatchObject({ before: undefined });
    expect(store.snapshotOf(last, at.last)).toMatchObject({ after: null });
  });

  it("re-derives a row whose extras change and notifies subscribers", () => {
    const store = createPaneRowStore(baseState());
    const before = store.snapshotOf(middle, at.middle);
    const untouched = store.snapshotOf(last, at.last);
    const listener = jest.fn();
    const followUps = new Map([["middle", { id: "follow-up-1" }]]);

    store.subscribe(listener);
    store.set(baseState({ extras: { ...NO_EXTRAS, followUps } as unknown as ChatExtrasRowData }));

    expect(listener).toHaveBeenCalledTimes(1);
    expect(store.snapshotOf(middle, at.middle)).not.toBe(before);
    expect(store.snapshotOf(last, at.last)).toBe(untouched);
  });

  it("re-derives only the hinted row when its hint is dismissed", () => {
    const hinted = reply("hinted");
    const placement = { previous: middle, next: undefined };
    const store = createPaneRowStore(baseState());
    const before = store.snapshotOf(hinted, placement);
    const untouched = store.snapshotOf(middle, at.middle);

    store.set(baseState({ dismissedHints: ["hinted", "middle"] }));

    expect(store.snapshotOf(hinted, placement)).not.toBe(before);
    expect(store.snapshotOf(middle, at.middle)).toBe(untouched);
  });

  it("passes a decision change only to decision rows", () => {
    const resolved = decision("resolved");
    const placement = { previous: middle, next: undefined };
    const store = createPaneRowStore(baseState());
    const before = store.snapshotOf(resolved, placement);
    const untouched = store.snapshotOf(middle, at.middle);

    store.set(baseState({ decision: { id: "decision-1" } as unknown as PaneRowState["decision"] }));

    expect(store.snapshotOf(resolved, placement)).not.toBe(before);
    expect(store.snapshotOf(middle, at.middle)).toBe(untouched);
  });

  it("re-derives when the row's neighbours change", () => {
    const store = createPaneRowStore(baseState());
    const before = store.snapshotOf(middle, at.middle);

    expect(store.snapshotOf(middle, { previous: first, next: undefined })).not.toBe(before);
  });
});
