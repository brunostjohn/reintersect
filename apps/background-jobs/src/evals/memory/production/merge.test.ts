import type {
  MemoryExistingMemorySource,
  MemoryModelInput,
  MemoryNewMessageSource,
} from "@reintersect/agent-memory";
import type {
  ProductionChain,
  ProductionChainEntry,
  ProductionLinkConfidence,
  ProductionTrace,
} from "#evals/memory/production/types";
import { describe, expect, it } from "@effect/vitest";
import { Array } from "effect";
import { mergeProductionChain, mergeProductionModelInputs } from "#evals/memory/production/merge";
import { mergedProductionWindow } from "#evals/memory/production/windows";

const MINUTE = 60_000;

const message = (handle: string, text: string): MemoryNewMessageSource => ({
  handle,
  from: "m1",
  role: "person",
  observedOn: "2026-10-01",
  context: false,
  evidenceFor: null,
  repositoryHandle: null,
  text,
  servingRequestOf: null,
});

const memory = (handle: string, text: string): MemoryExistingMemorySource => ({
  handle,
  text,
  kind: "knowledge",
  scope: { kind: "workspace" },
  status: "current",
  recordedOn: "2026-09-30",
});

interface InputOptions {
  readonly messages: ReadonlyArray<MemoryNewMessageSource>;
  readonly currentDate?: string;
  readonly members?: MemoryModelInput["members"];
  readonly existingMemories?: ReadonlyArray<MemoryExistingMemorySource>;
  readonly priorText?: string;
}

const input = ({
  messages,
  currentDate = "2026-10-01",
  members = [],
  existingMemories = [],
  priorText,
}: InputOptions): MemoryModelInput => ({
  mode: { personalExtraction: false, sourceKind: "coding_session" },
  currentDate,
  workspace: { name: "Acme", profile: null },
  people: [{ handle: "m1", name: "Ada Owner", isOwner: true }],
  peopleProfiles: [],
  members,
  circles: [],
  repositories: [
    { handle: "r1", label: "acme/app", defaultBranch: "main", origin: "named", profile: null },
  ],
  existingMemories,
  priorMessages:
    priorText === undefined
      ? []
      : [{ handle: "p1", from: "m1", role: "person", observedOn: "2026-10-01", text: priorText }],
  newMessages: messages,
});

const trace = (
  traceId: string,
  atMs: number,
  modelInput: MemoryModelInput,
  memoryCount = 0,
): ProductionTrace => ({
  traceId,
  atMs,
  sourceKind: "coding_session",
  model: "openai/gpt-5.6-terra",
  promptVersion: "v1",
  costUsd: 0.02,
  inputTokens: 1000,
  outputTokens: 40,
  memoryCount,
  staticPromptChars: 100,
  modelInput,
});

const chainOf = (
  traces: readonly [ProductionTrace, ...ProductionTrace[]],
  links: ReadonlyArray<ProductionLinkConfidence> = [],
): ProductionChain => {
  const [head, ...rest] = traces;
  const entries: readonly [ProductionChainEntry, ...ProductionChainEntry[]] = [
    { trace: head, link: null },
    ...Array.map(rest, (entry, index) => ({ trace: entry, link: links[index] ?? "exact" })),
  ];

  return { bucket: "bucket", start: "session_start", entries };
};

const small = (traceId: string, atMs: number) =>
  trace(traceId, atMs, input({ messages: [message("s1", `text of ${traceId}`)] }));

const groupIds = (chain: ProductionChain) =>
  Array.map(mergeProductionChain(chain), ({ entries, splitReason }) => ({
    ids: Array.map(entries, ({ trace: entry }) => entry.traceId),
    splitReason,
  }));

describe("mergeProductionChain", () => {
  it("merges consecutive extractions that stay under every cap into one window", () => {
    expect(
      groupIds(chainOf([small("a", 0), small("b", MINUTE), small("c", 2 * MINUTE)])),
    ).toStrictEqual([{ ids: ["a", "b", "c"], splitReason: "chain_end" }]);
  });

  it("splits on a ten minute idle gap", () => {
    expect(groupIds(chainOf([small("a", 0), small("b", 10 * MINUTE)]))).toStrictEqual([
      { ids: ["a"], splitReason: "idle" },
      { ids: ["b"], splitReason: "chain_end" },
    ]);
  });

  it("splits once the window would span more than sixty minutes", () => {
    const traces = Array.makeBy(14, (index) => small(`t${index}`, index * 5 * MINUTE));
    const groups = groupIds(chainOf([small("start", -MINUTE), ...traces]));

    expect(Array.map(groups, ({ splitReason }) => splitReason)).toStrictEqual([
      "span",
      "chain_end",
    ]);
    expect(groups[0]?.ids).toHaveLength(13);
  });

  it("splits rather than truncates at the 200 event cap", () => {
    const many = (traceId: string, atMs: number, count: number) =>
      trace(
        traceId,
        atMs,
        input({ messages: Array.makeBy(count, (index) => message(`s${index + 1}`, "x")) }),
      );

    expect(groupIds(chainOf([many("a", 0, 150), many("b", MINUTE, 60)]))).toStrictEqual([
      { ids: ["a"], splitReason: "events" },
      { ids: ["b"], splitReason: "chain_end" },
    ]);
  });

  it("splits rather than truncates at the 60,000 character cap", () => {
    const wide = (traceId: string, atMs: number, chars: number) =>
      trace(traceId, atMs, input({ messages: [message("s1", "y".repeat(chars))] }));

    expect(groupIds(chainOf([wide("a", 0, 40_000), wide("b", MINUTE, 30_000)]))).toStrictEqual([
      { ids: ["a"], splitReason: "chars" },
      { ids: ["b"], splitReason: "chain_end" },
    ]);
  });

  it("splits when the roster changes between extractions", () => {
    const joined = trace(
      "b",
      MINUTE,
      input({ messages: [message("s1", "after")], members: [{ handle: "m2", name: "Bo" }] }),
    );

    expect(groupIds(chainOf([small("a", 0), joined]))).toStrictEqual([
      { ids: ["a"], splitReason: "roster" },
      { ids: ["b"], splitReason: "chain_end" },
    ]);
  });
});

describe("mergeProductionModelInputs", () => {
  const first = input({
    messages: [message("s1", "one"), message("s2", "two")],
    existingMemories: [memory("e1", "Deploys run on Fridays."), memory("e2", "CI uses Bun.")],
    priorText: "from before",
  });
  const second = input({
    messages: [message("s1", "three")],
    currentDate: "2026-10-02",
    existingMemories: [memory("e1", "CI uses Bun."), memory("e2", "The app is on Railway.")],
    priorText: "two",
  });
  const merged = mergeProductionModelInputs([first, second]);

  it("renumbers new messages in order so handles stay unique", () => {
    expect(Array.map(merged.newMessages, ({ handle, text }) => [handle, text])).toStrictEqual([
      ["s1", "one"],
      ["s2", "two"],
      ["s3", "three"],
    ]);
  });

  it("deduplicates and renumbers the union of existing memories", () => {
    expect(Array.map(merged.existingMemories, ({ handle, text }) => [handle, text])).toStrictEqual([
      ["e1", "Deploys run on Fridays."],
      ["e2", "CI uses Bun."],
      ["e3", "The app is on Railway."],
    ]);
  });

  it("takes prior messages from the first window and context from the latest", () => {
    expect(Array.map(merged.priorMessages, ({ text }) => text)).toStrictEqual(["from before"]);
    expect(merged.currentDate).toBe("2026-10-02");
  });
});

describe("mergedProductionWindow", () => {
  it("records constituents, summed labels, the weakest link and whether it holds the head", () => {
    const chain = chainOf(
      [
        trace("a", 0, input({ messages: [message("s1", "one")] }), 2),
        trace("b", MINUTE, input({ messages: [message("s1", "two")] }), 1),
        trace("c", 30 * MINUTE, input({ messages: [message("s1", "three")] }), 0),
      ],
      ["weak", "exact"],
    );
    const [firstGroup, secondGroup] = mergeProductionChain(chain);
    const head =
      firstGroup === undefined ? null : mergedProductionWindow({ chain, group: firstGroup });
    const tail =
      secondGroup === undefined ? null : mergedProductionWindow({ chain, group: secondGroup });

    expect(head?.constituentTraceIds).toStrictEqual(["a", "b"]);
    expect(head?.originalMemoryCount).toBe(3);
    expect(head?.chainConfidence).toBe("weak");
    expect(head?.chainStart).toBe("session_start");
    expect(head?.id.startsWith("coding-session-")).toBe(true);
    expect(tail?.chainConfidence).toBe("single");
    expect(tail?.chainStart).toBe("continued");
    expect(tail?.sessionKey).toBe(head?.sessionKey);
  });
});
