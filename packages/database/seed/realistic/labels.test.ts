import type { PlannedMessage } from "./messages";
import { HashMap, Option } from "effect";
import { describe, expect, it } from "vitest";
import { labelMessages } from "./labels";

const message = (id: string, createdAt: number, gold = "a"): PlannedMessage => ({
  scriptId: id,
  id,
  atMs: createdAt,
  createdAt,
  personId: "kai",
  actorId: "m-kai",
  memberId: Option.some("m-kai"),
  text: id,
  editedAt: Option.none(),
  replyToScriptId: Option.none(),
  pinned: false,
  gold,
  mentions: [],
  references: [],
  attachments: [],
});

const place = (messageId: string, atMs: number, target: string | null) => ({
  messageId,
  atMs,
  target: Option.fromNullable(target),
});

const labelOf = (state: ReturnType<typeof labelMessages>, id: string) =>
  Option.getOrThrow(HashMap.get(state.assignments, id));

const MESSAGES = [message("m1", 10), message("m2", 20), message("m3", 30), message("m4", 40)];

describe("labelMessages", () => {
  it("starts unfiled, then takes the latest machine placement", () => {
    const state = labelMessages({
      messages: MESSAGES,
      filedOnSend: [],
      placements: [place("m1", 11, "a"), place("m1", 60, "b"), place("m2", 21, null)],
      labelOps: [],
    });

    expect(labelOf(state, "m1")).toEqual({ key: Option.some("b"), filing: "machine" });
    expect(labelOf(state, "m2")).toEqual({ key: Option.none(), filing: "machine" });
    expect(labelOf(state, "m3")).toEqual({ key: Option.none(), filing: "pending" });
  });

  it("never lets the machine move explicit or corrected messages", () => {
    const state = labelMessages({
      messages: MESSAGES,
      filedOnSend: ["m1"],
      placements: [place("m1", 11, "b"), place("m2", 70, "b")],
      labelOps: [{ kind: "move", atMs: 50, messageId: "m2", target: Option.some("c") }],
    });

    expect(labelOf(state, "m1")).toEqual({ key: Option.some("a"), filing: "explicit" });
    expect(labelOf(state, "m2")).toEqual({ key: Option.some("c"), filing: "corrected" });
  });

  it("splits a conversation from a message onwards", () => {
    const state = labelMessages({
      messages: MESSAGES,
      filedOnSend: [],
      placements: [place("m1", 11, "a"), place("m2", 21, "a"), place("m3", 31, "a")],
      labelOps: [{ kind: "split", atMs: 45, messageId: "m2", into: "b" }],
    });

    expect(labelOf(state, "m1").key).toEqual(Option.some("a"));
    expect(labelOf(state, "m2")).toEqual({ key: Option.some("b"), filing: "corrected" });
    expect(labelOf(state, "m3").key).toEqual(Option.some("b"));
    expect(HashMap.get(state.createdAt, "b")).toEqual(Option.some(45));
  });

  it("merges a conversation away and treats it as stale afterwards", () => {
    const state = labelMessages({
      messages: MESSAGES,
      filedOnSend: [],
      placements: [place("m1", 11, "a"), place("m2", 21, "b"), place("m3", 60, "a")],
      labelOps: [{ kind: "merge", atMs: 50, from: "a", into: "b" }],
    });

    expect(labelOf(state, "m1")).toEqual({ key: Option.some("b"), filing: "corrected" });
    expect(labelOf(state, "m3")).toEqual({ key: Option.none(), filing: "pending" });
    expect(HashMap.get(state.merged, "a")).toEqual(Option.some("b"));
  });
});
