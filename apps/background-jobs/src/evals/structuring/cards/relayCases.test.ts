import { describe, expect, it } from "@effect/vitest";
import { DEFAULT_STATUS_SET } from "@reintersect/chat-structuring/status";
import { Array, Option } from "effect";
import { statusPrompt } from "#circleChat/prompts/cards";
import { RELAY_CASES, relayCaseInput, scoreRelay } from "./relayCases";

describe("RELAY_CASES", () => {
  it("builds a status prompt that lists every outside wait and cites real messages", () => {
    for (const testCase of RELAY_CASES) {
      const built = Option.getOrThrow(relayCaseInput(testCase));
      const prompt = statusPrompt(built.input, DEFAULT_STATUS_SET);
      const ids = Array.map(built.input.messages, ({ id }) => id);

      expect(prompt).toContain("Waiting on people outside the workspace:");
      for (const wait of testCase.waits) expect(prompt).toContain(wait.why);
      for (const { messageId } of built.expected) expect(ids).toContain(messageId);
    }
  });

  it("holds two relays, one chase and no relay to the second wait", () => {
    expect(Array.map(RELAY_CASES, ({ relayed }) => relayed.length)).toStrictEqual([1, 1, 0]);
  });
});

describe("scoreRelay", () => {
  it("counts hits, misses and wrong relays by wait and message", () => {
    expect(
      scoreRelay(
        [{ wait: "x1", messageId: "m1" }],
        [
          { wait: "x1", messageId: "m1" },
          { wait: "x2", messageId: "m1" },
        ],
      ),
    ).toStrictEqual({ hits: 1, misses: 0, wrong: 1 });
  });
});
