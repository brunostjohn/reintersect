import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { DeepPartial } from "ai";
import type { AllParts, PartByType } from "./types";
import { describe, expect, expectTypeOf, it } from "vitest";
import { getConnectionActivity } from "$lib/components/agents/integrations/connectionActivity";
import { isChainPart, isErrorPart } from "$lib/components/agents/messages/messageSegments";
import { getChainPartActivity } from "./chainPartActivity";

const activity = (part: AllParts) => {
  if (!isChainPart(part)) return;
  if (part.type === "tool-createConnection") return getConnectionActivity(part, undefined);

  return getChainPartActivity(part);
};

describe("partial renderer payloads", () => {
  it("keeps nested outputs partial after narrowing the part and its state", () => {
    type StoredAsset = Extract<AgentUIMessage["parts"][number], { type: "tool-ViewAsset" }>;
    type StoredOutput = Extract<StoredAsset, { state: "output-available" }>["output"];
    type Output = Extract<PartByType<"tool-ViewAsset">, { state: "output-available" }>["output"];

    expectTypeOf<Output>().toEqualTypeOf<DeepPartial<StoredOutput> | undefined>();
  });

  it.each<AllParts>([
    {
      type: "tool-ViewAsset",
      state: "output-available",
      toolCallId: "asset",
      input: undefined,
      output: { fileName: "deck.pdf", range: { kind: "sheet", rows: {} }, video: {} },
    },
    {
      type: "tool-FindInAsset",
      state: "output-available",
      toolCallId: "find",
      input: undefined,
      output: undefined,
    },
    {
      type: "tool-LookupEmoji",
      state: "output-available",
      toolCallId: "emoji",
      input: undefined,
      output: { results: [undefined, {}, { name: "hello" }] },
    },
    {
      type: "tool-MarkTodoDone",
      state: "output-available",
      toolCallId: "todo",
      input: {},
      output: { todos: [undefined, {}, { title: "Write the tests" }] },
    },
    {
      type: "tool-createConnection",
      state: "output-available",
      toolCallId: "connection",
      input: undefined,
      output: { outcome: "failed" },
    },
  ])("renders incomplete $type payloads through the shared type guard", (part) => {
    const label = activity(part)?.label;

    expect(label).toBeTruthy();
    expect(label).not.toMatch(/undefined|NaN/);
  });

  it("keeps custom data partial after narrowing", () => {
    const data = (part: AllParts) => (isErrorPart(part) ? part.data : undefined);
    type StoredData = Extract<AgentUIMessage["parts"][number], { type: "data-agentError" }>["data"];

    expectTypeOf<ReturnType<typeof data>>().toEqualTypeOf<DeepPartial<StoredData> | undefined>();
    expect(data({ type: "data-agentError", data: { phase: "retrying" } })).toEqual({
      phase: "retrying",
    });
  });

  it("does not turn missing todo input into a cleared list", () => {
    expect(
      activity({
        type: "tool-SetTodos",
        state: "output-available",
        toolCallId: "todos",
        input: undefined,
        output: undefined,
      })?.label,
    ).toBe("Updated the todos.");
  });
});
