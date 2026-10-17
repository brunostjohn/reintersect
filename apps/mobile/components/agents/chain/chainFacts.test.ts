/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import { Option } from "effect";
import {
  decodeChainRecord,
  liveChainFacts,
  mergeChainFacts,
  NO_CHAIN_FACTS,
  toolSlugList,
  turnStartedAt,
} from "./chainFacts";

const execute = (state: string, slugs: readonly string[]) => ({
  type: "tool-ExecuteConnectorTools",
  state,
  input: { tools: slugs.map((tool_slug) => ({ tool_slug })) },
});

describe("decodeChainRecord", () => {
  it("reads a persisted chain summary and defaults the missing counts", () => {
    expect(
      Option.getOrUndefined(
        decodeChainRecord({
          complete: true,
          durationMs: 12_000,
          startedAt: 5,
          chainOrdinal: 1,
          itemCount: 3,
          toolCalls: [{ slug: "LINEAR_LIST_ISSUES", count: 2 }],
          connectedSlugs: ["linear"],
          questionCount: 1,
        }),
      ),
    ).toEqual({
      durationMs: 12_000,
      startedAt: 5,
      chainOrdinal: 1,
      toolCalls: [{ slug: "LINEAR_LIST_ISSUES", count: 2 }],
      connectedSlugs: ["linear"],
      questionCount: 1,
      subagentCount: 0,
      webSearchCount: 0,
    });
  });

  it("ignores rows without a chain summary", () => {
    expect(Option.isNone(decodeChainRecord(null))).toBe(true);
  });
});

describe("liveChainFacts", () => {
  it("counts tool calls, connections, answers, subagents and web searches", () => {
    expect(
      liveChainFacts([
        execute("output-available", ["LINEAR_LIST_ISSUES", "LINEAR_LIST_ISSUES", "GMAIL_SEND"]),
        execute("input-streaming", ["SLACK_POST"]),
        {
          type: "tool-createConnection",
          state: "output-available",
          output: { outcome: "connected", toolkitSlug: "linear" },
        },
        { type: "tool-multiChoice", state: "output-available", output: { answers: [1, 2] } },
        { type: "tool-Agent", state: "output-available" },
        { type: "tool-Task", state: "input-available" },
        { type: "tool-webSearch", state: "output-available" },
        { type: "reasoning", text: "thinking" },
      ]),
    ).toEqual({
      toolCalls: [
        { slug: "LINEAR_LIST_ISSUES", count: 2 },
        { slug: "GMAIL_SEND", count: 1 },
      ],
      connectedSlugs: ["linear"],
      questionCount: 2,
      subagentCount: 2,
      webSearchCount: 1,
    });
  });

  it("has no facts for an empty chain", () => {
    expect(liveChainFacts([])).toEqual(NO_CHAIN_FACTS);
  });
});

describe("mergeChainFacts", () => {
  it("adds the live patch to the persisted summary", () => {
    const merged = mergeChainFacts(
      { ...NO_CHAIN_FACTS, toolCalls: [{ slug: "A", count: 1 }], connectedSlugs: ["x"] },
      {
        ...NO_CHAIN_FACTS,
        toolCalls: [
          { slug: "A", count: 2 },
          { slug: "B", count: 1 },
        ],
        connectedSlugs: ["x", "y"],
        webSearchCount: 1,
      },
    );

    expect(merged.toolCalls).toEqual([
      { slug: "A", count: 3 },
      { slug: "B", count: 1 },
    ]);
    expect(merged.connectedSlugs).toEqual(["x", "y"]);
    expect(merged.webSearchCount).toBe(1);
    expect(toolSlugList(merged)).toEqual(["A", "A", "A", "B"]);
  });
});

describe("turnStartedAt", () => {
  const timed = (startedAt: number) => ({ metadata: { timing: { startedAt, steps: [] } } });

  it("prefers the stored message timing, then the live one", () => {
    expect(turnStartedAt(timed(10), timed(20))).toBe(10);
    expect(turnStartedAt({ parts: [] }, timed(20))).toBe(20);
    expect(turnStartedAt(undefined, undefined)).toBeUndefined();
  });
});
