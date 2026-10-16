import type { ConnectorExecuteItem } from "@reintersect/database/agentTranscript";
import { describe, expect, it } from "@effect/vitest";
import { Option, Struct } from "effect";
import { cappedSnapshot, ITEM_OUTPUT_MAX_CHARS, truncateItemOutput } from "./executeTruncation";

const ISSUES = Array.from({ length: 400 }, (_, index) => ({
  id: `ENG-${index}`,
  title: `Issue ${index} ${"x".repeat(60)}`,
  done: index % 2 === 0,
}));

const truncatedData = <A>(data: unknown) => data as A;

const mcpOutput = (data: unknown) =>
  truncateItemOutput({
    toolCallId: "call-1",
    index: 1,
    source: "mcp",
    response: { successful: true, data, error: null },
  });

describe("truncateItemOutput", () => {
  it("leaves an output under the limit untouched", () => {
    const response = { successful: true, data: { issues: ISSUES.slice(0, 3) }, error: null };

    expect(
      truncateItemOutput({ toolCallId: "call-1", index: 0, source: "composio", response }),
    ).toEqual({ response, truncated: Option.none(), fullOutput: Option.none() });
  });

  it("replaces a large output with its structure and beginning and keeps the full output", () => {
    const data = { issues: ISSUES, pageInfo: { hasNextPage: true } };
    const json = JSON.stringify(data);

    const truncated = truncateItemOutput({
      toolCallId: "call-1",
      index: 2,
      source: "composio",
      response: { successful: true, data, error: null },
    });
    const shown = truncatedData<{ readonly preview: string }>(truncated.response.data);

    expect(json.length).toBeGreaterThan(ITEM_OUTPUT_MAX_CHARS);
    expect(truncated.truncated).toEqual(
      Option.some({ fullOutputId: "call-1:2", originalChars: json.length }),
    );
    expect(truncated.fullOutput).toEqual(Option.some(data));
    expect(truncated.response).toMatchObject({
      successful: true,
      error: null,
      data: {
        truncated: true,
        originalChars: json.length,
        shape: {
          issues: { array: 400, item: { id: "string(5)", title: "string(68)", done: "boolean" } },
          pageInfo: { hasNextPage: "boolean" },
        },
      },
    });
    expect(json.startsWith(shown.preview)).toBe(true);
    expect(JSON.stringify(Struct.omit(shown, "preview")).length + shown.preview.length).toBe(
      ITEM_OUTPUT_MAX_CHARS,
    );
  });

  it("keeps web search citations so the citation readers still find them", () => {
    const citations = Array.from({ length: 30 }, (_, index) => ({
      url: `https://example.com/${index}`,
      title: `Result ${index}`,
      snippet: "y".repeat(1000),
    }));

    const truncated = truncateItemOutput({
      toolCallId: "call-1",
      index: 0,
      source: "composio",
      response: { successful: true, data: { citations, answer: "z".repeat(5000) }, error: null },
    });

    expect(truncated.response.data).toMatchObject({
      citations: citations.map(({ url, title }) => ({ url, title })),
    });
  });

  it("keeps an MCP output's beginning as text for the fence to wrap", () => {
    const text = "line <b>&amp;</b>\n".repeat(3000);
    const shown = truncatedData<{ readonly text: string }>(mcpOutput({ text }).response.data);

    expect(text.startsWith(shown.text)).toBe(true);
    expect(JSON.stringify(Struct.omit(shown, "text")).length + shown.text.length).toBe(
      ITEM_OUTPUT_MAX_CHARS,
    );
    expect(shown).not.toHaveProperty("preview");
    expect(shown).not.toHaveProperty("structuredContent");
  });

  it("splits the budget evenly when an MCP text and its structured content are both large", () => {
    const text = "a".repeat(40_000);
    const structured = { rows: "b".repeat(40_000) };
    const shown = truncatedData<{ readonly text: string; readonly structuredContent: string }>(
      mcpOutput({ text, structuredContent: structured }).response.data,
    );
    const budget =
      ITEM_OUTPUT_MAX_CHARS -
      JSON.stringify(Struct.omit(shown, "text", "structuredContent")).length;

    expect(shown.text).toBe(text.slice(0, Math.ceil(budget / 2)));
    expect(shown.structuredContent).toBe(
      JSON.stringify(structured).slice(0, budget - Math.ceil(budget / 2)),
    );
  });

  it("keeps small structured content whole and gives the text the rest", () => {
    const text = "a".repeat(40_000);
    const structured = { total: 1 };
    const shown = truncatedData<{ readonly text: string; readonly structuredContent: unknown }>(
      mcpOutput({ text, structuredContent: structured }).response.data,
    );
    const budget =
      ITEM_OUTPUT_MAX_CHARS -
      JSON.stringify(Struct.omit(shown, "text", "structuredContent")).length;

    expect(shown.structuredContent).toEqual(structured);
    expect(shown.text).toBe(text.slice(0, budget - JSON.stringify(structured).length));
  });

  it("gives the whole budget to the text when it mirrors the structured content", () => {
    const structured = { rows: Array.from({ length: 4000 }, (_, index) => ({ id: index })) };
    const text = JSON.stringify(structured);
    const shown = truncatedData<{ readonly text: string }>(
      mcpOutput({ text, structuredContent: structured }).response.data,
    );

    expect(shown).not.toHaveProperty("structuredContent");
    expect(JSON.stringify(Struct.omit(shown, "text")).length + shown.text.length).toBe(
      ITEM_OUTPUT_MAX_CHARS,
    );
  });
});

describe("cappedSnapshot", () => {
  const ITEM: ConnectorExecuteItem = {
    index: 3,
    tool_slug: "LINEAR_LIST_ISSUES",
    source: "composio",
    toolkit: "linear",
    toolkitName: "Linear",
    status: "succeeded",
  };

  it("leaves an unsettled item without a full output", () => {
    expect(cappedSnapshot({ toolCallId: "call-1", item: { ...ITEM, status: "running" } })).toEqual({
      item: { ...ITEM, status: "running" },
      fullOutput: Option.none(),
    });
  });

  it("marks a large settled item and keeps its full output beside it", () => {
    const data = { issues: ISSUES };
    const snapshot = cappedSnapshot({
      toolCallId: "call-1",
      item: { ...ITEM, response: { successful: true, data, error: null } },
    });

    expect(snapshot.item.truncated).toEqual({
      fullOutputId: "call-1:3",
      originalChars: JSON.stringify(data).length,
    });
    expect(snapshot.item.response?.data).toMatchObject({ truncated: true });
    expect(snapshot.fullOutput).toEqual(Option.some(data));
  });
});
