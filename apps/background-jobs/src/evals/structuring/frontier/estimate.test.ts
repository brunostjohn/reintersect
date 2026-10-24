import { Array, HashMap, Option } from "effect";
import { describe, expect, it } from "vitest";
import { tokenF1 } from "#evals/structuring/cards/lexical";
import { cutAtWord } from "#evals/structuring/cards/rules";
import {
  estimateCalls,
  REASONING_TOKENS,
  renderEstimate,
} from "#evals/structuring/frontier/estimate";

describe("paid run estimate", () => {
  const calls = [
    {
      label: "status",
      model: "openai/a",
      reasoning: "low" as const,
      prompt: "x".repeat(400),
      outputTokens: 100,
    },
    {
      label: "status",
      model: "openai/a",
      reasoning: "low" as const,
      prompt: "x".repeat(400),
      outputTokens: 100,
    },
    {
      label: "judge",
      model: "openai/b",
      reasoning: "none" as const,
      prompt: "x".repeat(40),
      outputTokens: 10,
    },
  ];

  it("adds up tokens per label and model and prices them from the catalogue", () => {
    const [status, judge] = estimateCalls(
      calls,
      HashMap.make(["openai/a", { prompt: 0.000_001, completion: 0.000_002 }]),
    );

    expect(status).toMatchObject({
      calls: 2,
      input: 200,
      output: 2 * (100 + REASONING_TOKENS.low),
    });
    expect(Option.map(status?.usd ?? Option.none(), (usd) => usd.toFixed(6))).toEqual(
      Option.some((200 * 0.000_001 + 2 * (100 + REASONING_TOKENS.low) * 0.000_002).toFixed(6)),
    );
    expect(judge?.usd).toEqual(Option.none());
  });

  it("shows a price under a cent to four decimals, as a Jev request costs", () => {
    const lines = renderEstimate(
      estimateCalls(
        [
          {
            label: "promise door jev",
            model: "jev",
            reasoning: "none",
            prompt: "x".repeat(400_000),
            outputTokens: 0,
          },
        ],
        HashMap.make(["jev", { prompt: 0.042 / 1_000_000, completion: 0 }]),
      ),
    );

    expect(lines[1]).toContain("about 100000 input and 0 output tokens, $0.0042");
    expect(Option.getOrElse(Array.last(lines), () => "")).toBe("  total: about $0.0042");
  });

  it("says when a model has no catalogue price", () => {
    const lines = renderEstimate(estimateCalls(calls, HashMap.empty()));

    expect(Array.some(lines, (line) => line.includes("price unknown"))).toBe(true);
    expect(Option.getOrElse(Array.last(lines), () => "")).toContain("no catalogue price");
  });
});

describe("rules card text and lexical overlap", () => {
  it("cuts at a word and drops trailing punctuation", () => {
    expect(cutAtWord("Hero copy v3 is in Figma and needs a cold read", 30)).toBe(
      "Hero copy v3 is in Figma and",
    );
    expect(cutAtWord("Hero copy v3 is in Figma. Can someone read it?", 25)).toBe(
      "Hero copy v3 is in Figma",
    );
    expect(cutAtWord("short one.", 30)).toBe("short one");
  });

  it("scores content-word overlap", () => {
    expect(tokenF1("Webhook retries for Fieldwork", "Fieldwork webhook retries")).toBe(1);
    expect(tokenF1("the plan", "a launch")).toBe(0);
  });
});
