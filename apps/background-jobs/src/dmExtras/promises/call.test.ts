import { describe, expect, it } from "@effect/vitest";
import { Array } from "effect";
import { callTurns } from "./call.ts";

const segment = (seq: number, participantId: string, text: string) => ({
  seq,
  participantId,
  startMs: seq * 1000,
  text,
});

describe("callTurns", () => {
  it("joins consecutive segments from one speaker into a turn", () => {
    const turns = callTurns("call_1", [
      segment(0, "p_ana", "I can take the"),
      segment(1, "p_ana", "pricing page."),
      segment(2, "p_kai", "Great, thanks."),
    ]);

    expect(
      Array.map(turns, ({ id, participantId, text }) => ({ id, participantId, text })),
    ).toStrictEqual([
      { id: "call_1:0", participantId: "p_ana", text: "I can take the pricing page." },
      { id: "call_1:2", participantId: "p_kai", text: "Great, thanks." },
    ]);
  });

  it("starts a new turn once a turn gets long", () => {
    const long = "word ".repeat(250).trim();
    const turns = callTurns("call_1", [segment(0, "p_ana", long), segment(1, "p_ana", long)]);

    expect(turns).toHaveLength(2);
  });

  it("returns nothing for an empty transcript", () => {
    expect(callTurns("call_1", [])).toStrictEqual([]);
  });
});
