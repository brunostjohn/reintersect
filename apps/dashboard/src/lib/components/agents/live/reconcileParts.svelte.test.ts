import type { LivePart } from "./types";
import { Predicate } from "effect";
import { flushSync } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import {
  createLiveParts,
  partSignature,
  reconcileParts,
  reconcileValue,
  stepSignature,
} from "./reconcileParts.svelte";

const cleanups: (() => void)[] = [];

afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
});

const field = (value: unknown, key: string) => (Predicate.isRecord(value) ? value[key] : undefined);

const track = (read: () => unknown) => {
  const counter = { runs: 0 };

  cleanups.push(
    $effect.root(() => {
      $effect(() => {
        read();
        counter.runs += 1;
      });
    }),
  );
  flushSync();

  return counter;
};

const textPart = (text: string) => ({ type: "text" as const, text, state: "streaming" as const });

const searchCall = (input: unknown, toolCallId = "call-1"): LivePart => ({
  type: "dynamic-tool",
  toolName: "search",
  toolCallId,
  state: "input-available",
  input,
});

const searchResult = (input: unknown, output: unknown): LivePart => ({
  type: "dynamic-tool",
  toolName: "search",
  toolCallId: "call-1",
  state: "output-available",
  input,
  output,
});

const asParts = (...values: unknown[]) => values as LivePart[];

const reconciled = (source: readonly LivePart[]) => {
  const parts = createLiveParts();

  reconcileParts(parts, source);

  return parts;
};

describe("reconcileParts", () => {
  it("notifies text readers but not type readers when a text delta lands", () => {
    const text = textPart("Hel");
    const source: LivePart[] = [text];
    const parts = reconciled(source);
    const typeReader = track(() => field(parts[0], "type"));
    const textReader = track(() => field(parts[0], "text"));

    text.text += "lo";
    reconcileParts(parts, source);
    flushSync();

    expect(field(parts[0], "text")).toBe("Hello");
    expect(typeReader.runs).toBe(1);
    expect(textReader.runs).toBe(2);
  });

  it("keeps each unchanged part's proxy and detaches live parts from the raw source", () => {
    const text = textPart("Hel");
    const source: LivePart[] = [text, searchCall({ query: "svelte" })];
    const parts = reconciled(source);
    const [first, second] = [parts[0], parts[1]];

    text.text += "lo";
    expect(field(parts[0], "text")).toBe("Hel");

    reconcileParts(parts, source);

    expect(parts[0]).toBe(first);
    expect(parts[1]).toBe(second);
    expect(parts[0]).not.toBe(text);
    expect(field(parts[0], "text")).toBe("Hello");
  });

  it("appends a new part without disturbing readers of earlier parts", () => {
    const source: LivePart[] = [textPart("Looking")];
    const parts = reconciled(source);
    const [first] = parts;
    const firstReader = track(() => field(parts[0], "type"));
    const lengthReader = track(() => parts.length);

    source.push(searchCall({ query: "svelte" }));
    reconcileParts(parts, source);
    flushSync();

    expect(parts).toHaveLength(2);
    expect(parts[0]).toBe(first);
    expect(parts[1]).toMatchObject({ type: "dynamic-tool", toolCallId: "call-1" });
    expect(firstReader.runs).toBe(1);
    expect(lengthReader.runs).toBe(2);
  });

  it("notifies nothing when a tool input is replaced by an equal object", () => {
    const source = [searchCall({ query: "svelte", limit: 3 })];
    const parts = reconciled(source);
    const [part] = parts;
    const input = field(part, "input");
    const inputReader = track(() => field(parts[0], "input"));
    const queryReader = track(() => field(field(parts[0], "input"), "query"));
    const stateReader = track(() => field(parts[0], "state"));

    source[0] = searchCall({ query: "svelte", limit: 3 });
    reconcileParts(parts, source);
    flushSync();

    expect(parts[0]).toBe(part);
    expect(field(parts[0], "input")).toBe(input);
    expect(inputReader.runs).toBe(1);
    expect(queryReader.runs).toBe(1);
    expect(stateReader.runs).toBe(1);
  });

  it("notifies only state readers when a tool call settles", () => {
    const source = [searchCall({ query: "svelte" })];
    const parts = reconciled(source);
    const [part] = parts;
    const typeReader = track(() => field(parts[0], "type"));
    const queryReader = track(() => field(field(parts[0], "input"), "query"));
    const stateReader = track(() => field(parts[0], "state"));

    source[0] = searchResult({ query: "svelte" }, { hits: 3 });
    reconcileParts(parts, source);
    flushSync();

    expect(parts[0]).toBe(part);
    expect(field(field(parts[0], "output"), "hits")).toBe(3);
    expect(typeReader.runs).toBe(1);
    expect(queryReader.runs).toBe(1);
    expect(stateReader.runs).toBe(2);
  });

  it("truncates parts the source no longer has", () => {
    const source: LivePart[] = [textPart("a"), textPart("b"), textPart("c")];
    const parts = reconciled(source);
    const [first] = parts;
    const lengthReader = track(() => parts.length);

    source.length = 1;
    reconcileParts(parts, source);
    flushSync();

    expect(parts).toHaveLength(1);
    expect(parts[0]).toBe(first);
    expect(lengthReader.runs).toBe(2);
  });

  it("replaces a slot whose part type, tool call, or value kind changes", () => {
    const source: LivePart[] = [textPart("thinking"), searchCall("raw")];
    const parts = reconciled(source);
    const [first, second] = [parts[0], parts[1]];

    source[0] = { type: "reasoning", text: "thinking", state: "streaming" };
    source[1] = searchCall({ query: "svelte" });
    reconcileParts(parts, source);

    expect(parts[0]).not.toBe(first);
    expect(field(parts[0], "type")).toBe("reasoning");
    expect(parts[1]).toBe(second);
    expect(field(field(parts[1], "input"), "query")).toBe("svelte");

    const [, tool] = parts;

    source[1] = searchCall({ query: "svelte" }, "call-2");
    reconcileParts(parts, source);

    expect(parts[1]).not.toBe(tool);
    expect(field(parts[1], "toolCallId")).toBe("call-2");
  });

  it("keeps the earliest start and the stored finish when a replay re-stamps the same part", () => {
    const source = asParts(
      { type: "step-start", startedAt: 1000 },
      { type: "reasoning", text: "**Plan**", state: "done", startedAt: 1000, finishedAt: 13_000 },
    );
    const live = reconciled(source);

    reconcileParts(
      live,
      asParts(
        { type: "step-start", startedAt: 50_000 },
        { type: "reasoning", text: "**Plan**", state: "streaming", startedAt: 50_000 },
      ),
    );

    expect(live[0]).toMatchObject({ startedAt: 1000 });
    expect(live[1]).toMatchObject({ state: "streaming", startedAt: 1000, finishedAt: 13_000 });

    reconcileParts(
      live,
      asParts(
        { type: "step-start", startedAt: 50_000 },
        {
          type: "reasoning",
          text: "**Plan**",
          state: "done",
          startedAt: 50_000,
          finishedAt: 50_100,
        },
      ),
    );

    expect(live[1]).toMatchObject({ state: "done", startedAt: 1000, finishedAt: 13_000 });
  });

  it("takes the source stamps for a part it has not timed or a different part", () => {
    const live = reconciled(
      asParts({ type: "reasoning", text: "**Plan**", state: "streaming", startedAt: 1000 }),
    );

    reconcileParts(
      live,
      asParts({
        type: "reasoning",
        text: "**Plan**",
        state: "done",
        startedAt: 1000,
        finishedAt: 9000,
      }),
    );

    expect(live[0]).toMatchObject({ startedAt: 1000, finishedAt: 9000 });

    reconcileParts(live, asParts({ type: "text", text: "Answer", state: "done" }));

    expect(live[0]).not.toHaveProperty("startedAt");
    expect(live[0]).not.toHaveProperty("finishedAt");
  });

  it("deletes keys the source dropped", () => {
    const source: LivePart[] = [
      { type: "text", text: "Hi", state: "streaming", providerMetadata: { vendor: { id: "x" } } },
    ];
    const parts = reconciled(source);

    source[0] = { type: "text", text: "Hi", state: "done" };
    reconcileParts(parts, source);

    expect(Object.keys(parts[0])).toEqual(["type", "text", "state"]);
    expect(field(parts[0], "state")).toBe("done");
  });
});

describe("reconcileValue", () => {
  it("reports whether the target could absorb the source in place", () => {
    const target = { type: "text", nested: { items: [1, 2, 3] } };

    expect(reconcileValue(target, { type: "text", nested: { items: [1, 4] } })).toBe(true);
    expect(target).toEqual({ type: "text", nested: { items: [1, 4] } });
    expect(reconcileValue({ type: "text" }, { type: "reasoning" })).toBe(false);
    expect(reconcileValue([1], { length: 1 })).toBe(false);
    expect(reconcileValue("a", "a")).toBe(true);
  });
});

describe("partSignature", () => {
  it("tracks a streamed thought's heading closing and its body starting, not every delta", () => {
    const thought = (text: string): LivePart => ({ type: "reasoning", text, state: "streaming" });
    const [opening, growing, closed, bodied, longer] = [
      "**Taking ",
      "**Taking it ",
      "**Taking it slow**",
      "**Taking it slow**\nThis ",
      "**Taking it slow**\nThis stream is",
    ].map((text) => partSignature(thought(text)));

    expect(growing).toBe(opening);
    expect(closed).not.toBe(growing);
    expect(bodied).not.toBe(closed);
    expect(longer).toBe(bodied);
    expect(partSignature(thought("**Taking it slow** for now"))).not.toBe(closed);
    expect(partSignature(thought("Plain thought"))).toBe(partSignature(thought("Plain thought.")));
  });

  it("ignores text content but tracks structure", () => {
    const streaming = partSignature(textPart("Hel"));

    expect(partSignature(textPart("Hello"))).toBe(streaming);
    expect(partSignature(textPart("   "))).not.toBe(streaming);
    expect(partSignature({ type: "text", text: "Hello", state: "done" })).not.toBe(streaming);
  });

  it("tracks tool state, call id, preliminary output, and errors", () => {
    const call = searchCall({ query: "svelte" });
    const result = searchResult({ query: "svelte" }, { hits: 3 });
    const failure: LivePart = {
      type: "dynamic-tool",
      toolName: "search",
      toolCallId: "call-1",
      state: "output-error",
      input: { query: "svelte" },
      errorText: "Timed out",
    };
    const preliminary: LivePart = {
      type: "dynamic-tool",
      toolName: "search",
      toolCallId: "call-1",
      state: "output-available",
      input: { query: "svelte" },
      output: { hits: 1 },
      preliminary: true,
    };
    const signatures = new Set([call, result, failure, preliminary].map(partSignature));

    expect(signatures.size).toBe(4);
    expect(partSignature(searchCall({ query: "svelte" }, "call-2"))).not.toBe(partSignature(call));
    expect(stepSignature([textPart("Hel"), call])).toBe(
      `${partSignature(textPart("Hel"))}|${partSignature(call)}`,
    );
  });
});
