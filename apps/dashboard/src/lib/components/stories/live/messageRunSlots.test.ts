import { describe, expect, it } from "vitest";
import {
  storyRunGone,
  storyRunGrouped,
  storyRunMessages,
  storyRunSettled,
  storyRunSlots,
} from "./messageRunSlots";

const rows = [
  { id: "m-3", text: "third" },
  { id: "m-1", text: "first" },
];

const idOf = ({ id }: { id: string }) => id;

describe("storyRunSlots", () => {
  it("keeps the order the story chose, not the order rows arrived in", () => {
    const slots = storyRunSlots({ messageIds: ["m-1", "m-3"], rows, idOf, complete: true });

    expect(slots.map(({ id }) => id)).toStrictEqual(["m-1", "m-3"]);
    expect(slots.every(({ kind }) => kind === "message")).toBe(true);
  });

  it("marks a missing message deleted only once the read is complete", () => {
    const loading = storyRunSlots({ messageIds: ["m-1", "m-2"], rows, idOf, complete: false });
    const settled = storyRunSlots({ messageIds: ["m-1", "m-2"], rows, idOf, complete: true });

    expect(loading[1]).toStrictEqual({ kind: "pending", id: "m-2" });
    expect(storyRunSettled(loading)).toBe(false);
    expect(settled[1]).toStrictEqual({ kind: "deleted", id: "m-2" });
    expect(storyRunSettled(settled)).toBe(true);
  });

  it("shows a repeated id once", () => {
    const slots = storyRunSlots({ messageIds: ["m-1", "m-1"], rows, idOf, complete: true });

    expect(slots).toHaveLength(1);
  });
});

describe("storyRunMessages", () => {
  it("skips deleted messages without leaving a gap", () => {
    const slots = storyRunSlots({ messageIds: ["m-1", "m-2", "m-3"], rows, idOf, complete: true });

    expect(storyRunMessages(slots).map(({ id }) => id)).toStrictEqual(["m-1", "m-3"]);
    expect(storyRunGone(slots)).toBe(false);
  });

  it("is gone only once every message is known to be deleted", () => {
    const deleted = storyRunSlots({ messageIds: ["m-8", "m-9"], rows, idOf, complete: true });
    const loading = storyRunSlots({ messageIds: ["m-8", "m-9"], rows, idOf, complete: false });

    expect(storyRunGone(deleted)).toBe(true);
    expect(storyRunGone(loading)).toBe(false);
  });
});

describe("storyRunGrouped", () => {
  const AT = Date.UTC(2026, 9, 24, 9);
  const message = (actorId: string, createdAt: number) => ({ author: { actorId }, createdAt });

  it("groups a follow-up from the same person within five minutes, like chat", () => {
    expect(storyRunGrouped(message("ada", AT), message("ada", AT + 60_000))).toBe(true);
  });

  it("starts a new group for another person, a long gap or the first message", () => {
    expect(storyRunGrouped(message("ada", AT), message("kai", AT + 1000))).toBe(false);
    expect(storyRunGrouped(message("ada", AT), message("ada", AT + 300_000))).toBe(false);
    expect(storyRunGrouped(undefined, message("ada", AT))).toBe(false);
  });
});
