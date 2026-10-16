import type { StoredConnectorOutput, TranscriptItemDetailRow, TranscriptPart } from "./types.ts";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { deterministicUlid } from "#ulid";
import { TOOL_OUTPUT_PREVIEW_MAX_LENGTH } from "./connectorOutput.ts";
import { transcriptRows } from "./rows.ts";
import {
  isStoredToolOutput,
  restoredDetailPart,
  storedItemDetail,
  TOOL_OUTPUT_INLINE_MAX_BYTES,
} from "./storedOutputs.ts";
import { untrustedFence } from "./untrustedContent.ts";
import { webSearchSourcesOf } from "./webSearch.ts";

const CONVERSATION_ID = "cmdofvr28000rslkayemretc1";

const MESSAGE_ID = "cmdofvr28000rslkayemretc8";

const PARENT_ID = "cmdofvr28000rslkayemretc9";

const part = (value: unknown) => value as TranscriptPart;

const bytesOf = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).byteLength;

const detailOf = (value: unknown): TranscriptItemDetailRow => ({
  itemId: `${MESSAGE_ID}:1`,
  conversationId: CONVERSATION_ID,
  part: part(value),
});

const SEARCH_RESPONSE = {
  successful: true,
  error: null,
  data: {
    citations: [
      {
        url: "https://example.com/effect",
        title: "Effect",
        publishedDate: "2026-01-01",
        snippet: "A long snippet the dashboard never shows.",
      },
      { url: "https://docs.example.org/schema", title: "Schema" },
    ],
    answer: "a".repeat(5000),
  },
};

const LIST_RESPONSE = {
  successful: true,
  error: null,
  data: {
    issues: [{ id: "REI-1" }, { id: "REI-2" }, { id: "REI-3" }],
    pageInfo: { hasNextPage: false },
  },
};

const CONNECTOR_OUTPUT = {
  successful: true,
  error: null,
  data: {
    results: [
      { tool_slug: "COMPOSIO_SEARCH_WEB", index: 0, error: null, response: SEARCH_RESPONSE },
      { tool_slug: "LINEAR_LIST_ISSUES", index: 1, error: null, response: LIST_RESPONSE },
      { tool_slug: "GMAIL_SEND_EMAIL", index: 2, error: "401 Unauthorized", response: null },
    ],
    total_count: 3,
    success_count: 2,
    error_count: 1,
  },
};

const connectorPart = (output: unknown) => ({
  type: "tool-ExecuteConnectorTools",
  toolCallId: "execute-1",
  state: "output-available",
  input: {
    tools: [
      { tool_slug: "COMPOSIO_SEARCH_WEB", arguments: { query: "effect schema" } },
      { tool_slug: "LINEAR_LIST_ISSUES", arguments: { limit: 3 } },
      { tool_slug: "GMAIL_SEND_EMAIL", arguments: { to: "fabia@example.com" } },
    ],
  },
  output,
});

const CONNECTOR_PART = connectorPart(CONNECTOR_OUTPUT);

const reducedOutputOf = (value: unknown) => {
  const { detail } = storedItemDetail(detailOf(value));

  return (detail.part as { output: unknown }).output;
};

const rowsOf = (...messageParts: unknown[]) =>
  transcriptRows({
    conversationId: CONVERSATION_ID,
    parentEvent: { id: PARENT_ID, sortPath: deterministicUlid(Date.UTC(2026, 0, 1), PARENT_ID) },
    message: { id: MESSAGE_ID, parts: messageParts.map(part) },
    settled: true,
  });

describe("storedItemDetail", () => {
  it("moves a connector call's full output to its own row", () => {
    const { detail, output } = storedItemDetail(detailOf(CONNECTOR_PART));

    expect(output).toStrictEqual(
      Option.some({
        itemId: `${MESSAGE_ID}:1`,
        conversationId: CONVERSATION_ID,
        output: CONNECTOR_OUTPUT,
      }),
    );
    expect(detail).toStrictEqual({
      ...detailOf(CONNECTOR_PART),
      part: { ...CONNECTOR_PART, output: reducedOutputOf(CONNECTOR_PART) },
    });
  });

  it("keeps each call's slug, status, error, sources, count and a short preview", () => {
    const reduced = reducedOutputOf(CONNECTOR_PART) as StoredConnectorOutput;
    const [search, list, failed] = reduced.data.results;

    expect(reduced).toMatchObject({
      successful: true,
      data: { total_count: 3, success_count: 2, error_count: 1 },
      outputStored: true,
      bytes: bytesOf(CONNECTOR_OUTPUT),
    });
    expect(reduced).not.toHaveProperty("error");
    expect(search).toMatchObject({
      index: 0,
      tool_slug: "COMPOSIO_SEARCH_WEB",
      successful: true,
      itemCount: 2,
      response: {
        data: {
          citations: [
            { url: "https://example.com/effect", title: "Effect", publishedDate: "2026-01-01" },
            { url: "https://docs.example.org/schema", title: "Schema" },
          ],
        },
      },
    });
    expect(search?.preview).toHaveLength(TOOL_OUTPUT_PREVIEW_MAX_LENGTH);
    expect(search?.preview?.endsWith("…")).toBe(true);
    expect(list).toStrictEqual({
      index: 1,
      tool_slug: "LINEAR_LIST_ISSUES",
      successful: true,
      itemCount: 3,
      preview: JSON.stringify(LIST_RESPONSE.data),
    });
    expect(failed).toStrictEqual({
      index: 2,
      tool_slug: "GMAIL_SEND_EMAIL",
      successful: false,
      error: "401 Unauthorized",
    });
    expect(isStoredToolOutput(reduced)).toBe(true);
  });

  it("keeps a reduced web search response readable as sources", () => {
    const reduced = reducedOutputOf(CONNECTOR_PART) as StoredConnectorOutput;

    expect(webSearchSourcesOf(reduced.data.results[0]?.response)).toStrictEqual(
      webSearchSourcesOf(SEARCH_RESPONSE),
    );
  });

  it("projects the same preview and summary from the reduced part", () => {
    const full = rowsOf({ type: "step-start", startedAt: 1000 }, CONNECTOR_PART);
    const reduced = rowsOf(
      { type: "step-start", startedAt: 1000 },
      { ...CONNECTOR_PART, output: reducedOutputOf(CONNECTOR_PART) },
    );

    expect(reduced.items.map(({ preview }) => preview)).toStrictEqual(
      full.items.map(({ preview }) => preview),
    );
    expect(reduced.message.transcriptSummary).toStrictEqual(full.message.transcriptSummary);
  });

  it("reads a call that failed as a whole and a response that reports failure", () => {
    const reduced = reducedOutputOf(
      connectorPart({
        successful: false,
        error: "Composio is unavailable",
        data: {
          results: [
            {
              tool_slug: "LINEAR_GET_ISSUE",
              index: 0,
              response: { successful: false, error: "Issue not found", data: null },
            },
          ],
        },
      }),
    );

    expect(reduced).toMatchObject({
      successful: false,
      error: "Composio is unavailable",
      data: {
        results: [
          {
            index: 0,
            tool_slug: "LINEAR_GET_ISSUE",
            successful: false,
            error: "Issue not found",
          },
        ],
      },
    });
  });

  it("caps a long error message", () => {
    const reduced = reducedOutputOf(
      connectorPart({ successful: false, error: "e".repeat(10_000), data: { results: [] } }),
    ) as StoredConnectorOutput;

    expect(reduced.error).toHaveLength(TOOL_OUTPUT_PREVIEW_MAX_LENGTH);
  });

  it("reads a harness subagent's connector output that arrived as JSON text", () => {
    const text = JSON.stringify(CONNECTOR_OUTPUT);
    const { detail, output } = storedItemDetail(detailOf(connectorPart(text)));

    expect(Option.map(output, (row) => row.output)).toStrictEqual(Option.some(text));
    expect((detail.part as { output: unknown }).output).toStrictEqual({
      ...(reducedOutputOf(CONNECTOR_PART) as StoredConnectorOutput),
      bytes: bytesOf(text),
    });
  });

  it("previews a connected app's text the way the app sent it", () => {
    const fixed = "The tool reported an error. Its message is in the output.";
    const fenced = untrustedFence({ source: "Linear", text: "<b>ENG-1</b> & co not found" });
    const reduced = reducedOutputOf(
      connectorPart({
        successful: false,
        error: null,
        logId: null,
        data: {
          results: [
            {
              index: 0,
              tool_slug: "mcp_linear__get_issue",
              source: "mcp",
              toolkit: "linear",
              toolkitName: "Linear",
              status: "failed",
              error: fixed,
              response: { successful: false, data: { text: fenced }, error: fixed },
            },
            {
              index: 1,
              tool_slug: "LINEAR_GET_ISSUE",
              source: "composio",
              toolkit: "linear",
              toolkitName: "Linear",
              status: "succeeded",
              response: { successful: true, data: { text: fenced }, error: null },
            },
          ],
        },
      }),
    ) as StoredConnectorOutput;
    const [mcp, composio] = reduced.data.results;

    expect(mcp).toMatchObject({
      successful: false,
      error: fixed,
      preview: JSON.stringify({ text: "<b>ENG-1</b> & co not found" }),
    });
    expect(composio?.preview).toBe(JSON.stringify({ text: fenced }));
  });

  it("previews a connected app's structured content as the JSON it sent", () => {
    const structured = { issues: [{ id: "ENG-1", title: "<b>Fix</b> login" }] };
    const reduced = reducedOutputOf(
      connectorPart({
        successful: true,
        error: null,
        logId: null,
        data: {
          results: [
            {
              index: 0,
              tool_slug: "mcp_linear__list_issues",
              source: "mcp",
              toolkit: "linear",
              toolkitName: "Linear",
              status: "succeeded",
              response: {
                successful: true,
                data: {
                  text: untrustedFence({ source: "Linear", text: "One issue." }),
                  structuredContent: untrustedFence({
                    source: "Linear",
                    text: JSON.stringify(structured),
                  }),
                },
                error: null,
              },
            },
          ],
        },
      }),
    ) as StoredConnectorOutput;

    expect(reduced.data.results[0]?.preview).toBe(
      JSON.stringify({ text: "One issue.", structuredContent: structured }),
    );
  });

  it("previews a connector output it cannot read as a multi-execute result", () => {
    expect(reducedOutputOf(connectorPart("The connector timed out."))).toStrictEqual({
      preview: "The connector timed out.",
      outputStored: true,
      bytes: bytesOf("The connector timed out."),
    });
  });

  it("stores any tool output over the inline limit with a preview", () => {
    const output = { stdout: "x".repeat(TOOL_OUTPUT_INLINE_MAX_BYTES), exitCode: 0 };
    const bash = {
      type: "tool-bash",
      toolCallId: "bash-1",
      state: "output-available",
      providerExecuted: true,
      input: { command: "cat build.log" },
      output,
    };
    const { detail, output: stored } = storedItemDetail(detailOf(bash));
    const reduced = (detail.part as { output: { preview: string } }).output;

    expect(Option.map(stored, (row) => row.output)).toStrictEqual(Option.some(output));
    expect(reduced).toStrictEqual({
      preview: reduced.preview,
      outputStored: true,
      bytes: bytesOf(output),
    });
    expect(reduced.preview).toHaveLength(TOOL_OUTPUT_PREVIEW_MAX_LENGTH);
    expect(reduced.preview.startsWith('{"stdout":"xxx')).toBe(true);
  });

  it("stores an oversize dynamic tool output", () => {
    const output = "y".repeat(TOOL_OUTPUT_INLINE_MAX_BYTES + 1);
    const { output: stored } = storedItemDetail(
      detailOf({
        type: "dynamic-tool",
        toolName: "mcp__linear__list_issues",
        toolCallId: "mcp-1",
        state: "output-available",
        input: {},
        output,
      }),
    );

    expect(Option.isSome(stored)).toBe(true);
  });

  it("leaves small tool outputs, unsettled calls and already stored outputs inline", () => {
    const small = detailOf({
      type: "tool-bash",
      toolCallId: "bash-1",
      state: "output-available",
      input: { command: "ls" },
      output: { stdout: "README.md", exitCode: 0 },
    });
    const pending = detailOf({ ...CONNECTOR_PART, state: "input-available", output: undefined });
    const failed = detailOf({
      ...CONNECTOR_PART,
      state: "output-error",
      output: undefined,
      errorText: "Denied",
    });
    const reduced = storedItemDetail(detailOf(CONNECTOR_PART)).detail;

    expect(storedItemDetail(small)).toStrictEqual({ detail: small, output: Option.none() });
    expect(storedItemDetail(pending)).toStrictEqual({ detail: pending, output: Option.none() });
    expect(storedItemDetail(failed)).toStrictEqual({ detail: failed, output: Option.none() });
    expect(storedItemDetail(reduced)).toStrictEqual({ detail: reduced, output: Option.none() });
  });
});

describe("restoredDetailPart", () => {
  it("puts the stored output back into a reduced part", () => {
    const { detail } = storedItemDetail(detailOf(CONNECTOR_PART));

    expect(restoredDetailPart(detail.part, Option.some(CONNECTOR_OUTPUT))).toStrictEqual(
      CONNECTOR_PART,
    );
  });

  it("keeps an old row's inline output and ignores a stray stored output", () => {
    const inline = part(CONNECTOR_PART);

    expect(restoredDetailPart(inline, Option.none())).toBe(inline);
    expect(restoredDetailPart(inline, Option.some({ stale: true }))).toBe(inline);
  });

  it("keeps the reduced part when its stored output is missing", () => {
    const { detail } = storedItemDetail(detailOf(CONNECTOR_PART));

    expect(restoredDetailPart(detail.part, Option.none())).toBe(detail.part);
  });
});
