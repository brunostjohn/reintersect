/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import type { StreamMarkItem } from "./chatGrouping";
import { CHAT_RESUME_GAP_MS } from "./chatGrouping";
import { conversationRails, RAIL_LANES_MAX, railHead } from "./chatStructure";

const NOON = new Date(2026, 9, 9, 12, 0).getTime();
const MINUTE = 60_000;

interface ItemOptions {
  readonly key: string;
  readonly conversationId: string | null;
  readonly at?: number;
  readonly starts?: boolean;
}

const item = ({ key, conversationId, at = NOON, starts = false }: ItemOptions): StreamMarkItem => ({
  key,
  kind: "message",
  conversationId,
  createdAt: at,
  startsConversation: starts,
});

const rails = (items: ReadonlyArray<StreamMarkItem>) =>
  Object.fromEntries(conversationRails(items));

describe("conversation rails", () => {
  it("joins a tangled pair of conversations with one lane each", () => {
    const result = rails([
      item({ key: "m1", conversationId: "typing", starts: true }),
      item({ key: "m2", conversationId: "price", starts: true }),
      item({ key: "m3", conversationId: "typing" }),
      item({ key: "m4", conversationId: "price" }),
    ]);

    expect(result.m1).toStrictEqual({
      stop: { lane: 0, conversationId: "typing", starts: true, ends: false },
      through: [],
    });
    expect(result.m2).toStrictEqual({
      stop: { lane: 1, conversationId: "price", starts: true, ends: false },
      through: [{ lane: 0, conversationId: "typing" }],
    });
    expect(result.m3).toStrictEqual({
      stop: { lane: 0, conversationId: "typing", starts: false, ends: true },
      through: [{ lane: 1, conversationId: "price" }],
    });
    expect(result.m4?.stop).toStrictEqual({
      lane: 1,
      conversationId: "price",
      starts: false,
      ends: true,
    });
  });

  it("passes unfiled messages through without a stop of their own", () => {
    const result = rails([
      item({ key: "m1", conversationId: "typing", starts: true }),
      item({ key: "m2", conversationId: null }),
      item({ key: "m3", conversationId: "typing" }),
    ]);

    expect(result.m2).toStrictEqual({
      stop: null,
      through: [{ lane: 0, conversationId: "typing" }],
    });
  });

  it("frees a lane once its conversation's last message has passed", () => {
    const result = rails([
      item({ key: "m1", conversationId: "typing", starts: true }),
      item({ key: "m2", conversationId: "typing" }),
      item({ key: "m3", conversationId: "price", starts: true }),
    ]);

    expect(result.m3?.stop?.lane).toBe(0);
  });

  it("starts a new run when a conversation resumes after a long gap", () => {
    const result = rails([
      item({ key: "m1", conversationId: "typing", starts: true }),
      item({ key: "m2", conversationId: "typing", at: NOON + CHAT_RESUME_GAP_MS }),
    ]);

    expect(result.m1?.stop).toMatchObject({ starts: true, ends: true });
    expect(result.m2?.stop).toMatchObject({ lane: 0, starts: true, ends: true });
  });

  it("leaves conversations off the rail once every lane is taken", () => {
    const opened = ["a", "b", "c", "d"].map((id, index) =>
      item({ key: `open-${id}`, conversationId: id, starts: true, at: NOON + index * MINUTE }),
    );
    const closed = ["a", "b", "c", "d"].map((id, index) =>
      item({ key: `close-${id}`, conversationId: id, at: NOON + (10 + index) * MINUTE }),
    );
    const result = rails([...opened, ...closed]);

    expect(result["open-d"]?.stop).toBeNull();
    expect(result["close-a"]?.through).toHaveLength(RAIL_LANES_MAX - 1);
  });
});

describe("rail head", () => {
  it("sits on the label line when the row has one", () => {
    expect(
      railHead({ dividers: 1, labelled: true, kind: "message", grouped: false, replying: false }),
    ).toBe(66);
  });

  it("follows the message header, below a reply line when there is one", () => {
    const base = { dividers: 0, labelled: false, kind: "message", grouped: false } as const;

    expect(railHead({ ...base, replying: false })).toBe(18);
    expect(railHead({ ...base, replying: true })).toBe(38);
    expect(railHead({ ...base, grouped: true, replying: false })).toBe(12);
  });

  it("centres on a record row's header", () => {
    expect(
      railHead({ dividers: 0, labelled: false, kind: "call", grouped: false, replying: false }),
    ).toBe(22);
  });
});
