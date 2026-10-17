/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import { DM_MOVE_MESSAGES_MAX, DM_MOVE_TITLE_MAX_LENGTH } from "@reintersect/zero/mutations";
import { Array, Option } from "effect";
import { defaultMoveTitle, isMovableDmMessage, moveRange } from "./moveSelection";

jest.mock("@reintersect/zero/mutations", () =>
  jest.requireActual("@/components/chat/model/jestMocks").zeroMutationsMock(),
);

const order = (...ids: ReadonlyArray<string>) =>
  Array.map(ids, (id) => ({ id, movable: !(id.startsWith("call") || id.startsWith("agent")) }));

const THREAD = order("a", "b", "call-1", "c", "agent-1", "d", "e");

const idsOf = (anchorId: string, focusId: string) =>
  Option.getOrNull(Option.map(moveRange({ order: THREAD, anchorId, focusId }), ({ ids }) => ids));

describe("moveRange", () => {
  it("selects only the anchor when it is picked again", () => {
    expect(idsOf("c", "c")).toStrictEqual(["c"]);
  });

  it("extends down to the picked message, in list order", () => {
    expect(idsOf("a", "d")).toStrictEqual(["a", "b", "c", "d"]);
  });

  it("extends up to the picked message, in list order", () => {
    expect(idsOf("d", "a")).toStrictEqual(["a", "b", "c", "d"]);
  });

  it("skips calls and Reintersect's replies inside the range", () => {
    expect(idsOf("b", "e")).toStrictEqual(["b", "c", "d", "e"]);
  });

  it("keeps the range when a skipped row is picked as its end", () => {
    expect(idsOf("a", "call-1")).toStrictEqual(["a", "b"]);
  });

  it("returns nothing when the anchor or the picked row has left the loaded rows", () => {
    expect(idsOf("gone", "a")).toBeNull();
    expect(idsOf("a", "gone")).toBeNull();
  });

  it("keeps the messages nearest the anchor when the range is over the limit", () => {
    const long = order(...Array.makeBy(DM_MOVE_MESSAGES_MAX + 10, (index) => `m${index}`));
    const first = "m0";
    const last = `m${DM_MOVE_MESSAGES_MAX + 9}`;

    const down = Option.getOrThrow(moveRange({ order: long, anchorId: first, focusId: last }));
    const up = Option.getOrThrow(moveRange({ order: long, anchorId: last, focusId: first }));

    expect(down.capped).toBe(true);
    expect(down.ids).toHaveLength(DM_MOVE_MESSAGES_MAX);
    expect(down.ids[0]).toBe(first);
    expect(up.capped).toBe(true);
    expect(up.ids).toHaveLength(DM_MOVE_MESSAGES_MAX);
    expect(up.ids.at(-1)).toBe(last);
  });

  it("is not capped at exactly the limit", () => {
    const exact = order(...Array.makeBy(DM_MOVE_MESSAGES_MAX, (index) => `m${index}`));
    const range = Option.getOrThrow(
      moveRange({ order: exact, anchorId: "m0", focusId: `m${DM_MOVE_MESSAGES_MAX - 1}` }),
    );

    expect(range.capped).toBe(false);
    expect(range.ids).toHaveLength(DM_MOVE_MESSAGES_MAX);
  });
});

describe("isMovableDmMessage", () => {
  it("moves only messages people wrote", () => {
    expect(isMovableDmMessage({ kind: "message" })).toBe(true);
    expect(isMovableDmMessage({ kind: "agent" })).toBe(false);
    expect(isMovableDmMessage({ kind: "call" })).toBe(false);
    expect(isMovableDmMessage({ kind: "system" })).toBe(false);
    expect(isMovableDmMessage({ kind: "moveLink" })).toBe(false);
  });
});

describe("defaultMoveTitle", () => {
  it("uses a short first message as it is", () => {
    expect(defaultMoveTitle("  Offsite on the 24th?  ")).toBe("Offsite on the 24th?");
  });

  it("uses only the first line", () => {
    expect(defaultMoveTitle("Offsite on the 24th?\nThe terrace is free.")).toBe(
      "Offsite on the 24th?",
    );
  });

  it("clips a long message at a word and stays inside the title limit", () => {
    const title = defaultMoveTitle(
      "Can we move the offsite to the 24th because the venue has the terrace free that whole week",
    );

    expect(title.length).toBeLessThanOrEqual(DM_MOVE_TITLE_MAX_LENGTH);
    expect(title.endsWith("…")).toBe(true);
    expect(title).not.toMatch(/\s…$/u);
  });

  it("never splits an emoji and counts it the way the mutator does", () => {
    const title = defaultMoveTitle("🎉".repeat(DM_MOVE_TITLE_MAX_LENGTH));

    expect(title.length).toBeLessThanOrEqual(DM_MOVE_TITLE_MAX_LENGTH);
    expect(title).toMatch(/^(?:🎉)+…$/u);
  });

  it("is empty when the first message has no text", () => {
    expect(defaultMoveTitle("")).toBe("");
  });
});
