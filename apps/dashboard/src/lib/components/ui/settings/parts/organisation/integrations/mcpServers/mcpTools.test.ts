import type { McpToolApproval, McpToolAsk } from "./types";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { allowedCount, approvalPayloadOf, mcpToolsOf, toolsNeedingReview } from "./mcpTools";

const READ = {
  name: "search_issues",
  title: "Search issues",
  description: "Find issues by text.",
  inputSchema: { type: "object" },
  annotations: { readOnlyHint: true, openWorldHint: false },
  consented: { readOnly: true, destructive: false },
  approval: "default",
};

const WRITE = {
  name: "create_issue",
  inputSchema: { type: "object" },
  annotations: { readOnlyHint: false, destructiveHint: false },
  consented: { readOnly: false, destructive: false },
  approval: "never",
};

const DESTRUCTIVE = {
  name: "delete_issue",
  inputSchema: { type: "object" },
  annotations: {},
  consented: { readOnly: false, destructive: true },
  approval: "always",
};

const READ_CLOSED = { readOnlyHint: true, openWorldHint: false };
const READ_OPEN = { readOnlyHint: true, openWorldHint: true };
const READ_UNHINTED = { readOnlyHint: true };
const WRITE_HINTS = { readOnlyHint: false, destructiveHint: false };
const DESTRUCTIVE_HINTS = {};

const SERVER_ASKS: ReadonlyArray<readonly [object, McpToolApproval, McpToolAsk]> = [
  [READ_CLOSED, "default", "auto"],
  [READ_OPEN, "default", "ask"],
  [READ_UNHINTED, "default", "ask"],
  [READ_UNHINTED, "never", "auto"],
  [READ_CLOSED, "always", "ask"],
  [WRITE_HINTS, "default", "ask"],
  [WRITE_HINTS, "never", "auto"],
  [DESTRUCTIVE_HINTS, "default", "ask"],
  [DESTRUCTIVE_HINTS, "never", "ask"],
  [DESTRUCTIVE_HINTS, "always", "ask"],
];

const STORED_CHOICES: ReadonlyArray<readonly [object, McpToolAsk, McpToolApproval]> = [
  [READ_CLOSED, "ask", "always"],
  [READ_CLOSED, "auto", "default"],
  [READ_UNHINTED, "ask", "default"],
  [READ_UNHINTED, "auto", "never"],
  [WRITE_HINTS, "ask", "default"],
  [WRITE_HINTS, "auto", "never"],
  [DESTRUCTIVE_HINTS, "ask", "default"],
  [DESTRUCTIVE_HINTS, "auto", "default"],
];

const toolsOf = (toolSnapshot: unknown, allowlist: ReadonlyArray<string> = []) =>
  mcpToolsOf({ toolSnapshot, allowlist });

const singleTool = (annotations: object, approval: McpToolApproval) => {
  const [tool] = toolsOf([{ ...READ, annotations, approval }]);

  if (tool === undefined) throw new Error("Missing fixture tool");

  return tool;
};

const toolNamed = (name: string) => {
  const tool = toolsOf([READ, WRITE, DESTRUCTIVE]).find((candidate) => candidate.name === name);

  if (tool === undefined) throw new Error(`Missing fixture tool ${name}`);

  return tool;
};

describe("mcpToolsOf", () => {
  it.each(SERVER_ASKS)("shows %j under %s as %s, like the server", (annotations, approval, ask) => {
    expect(singleTool(annotations, approval).ask).toBe(ask);
  });

  it("classifies tools the same way the server derives access", () => {
    const [read, write, destructive] = toolsOf([READ, WRITE, DESTRUCTIVE], ["search_issues"]);

    expect(read).toMatchObject({ kind: "read", allowed: true, ask: "auto", choice: "open" });
    expect(write).toMatchObject({ kind: "write", allowed: false, ask: "auto", choice: "open" });
    expect(destructive).toMatchObject({ kind: "destructive", ask: "ask", choice: "fixed" });
    expect(read?.title).toBe("Search issues");
    expect(write?.title).toBeNull();
  });

  it("never lets a destructive tool skip approval", () => {
    const [tool] = toolsOf([{ ...DESTRUCTIVE, approval: "never" }]);

    expect(tool).toMatchObject({ approval: "default", ask: "ask" });
  });

  it("lists the reasons a tool needs review again", () => {
    const tools = toolsOf([
      { ...READ, consented: null },
      { ...WRITE, consented: { readOnly: true, destructive: false } },
      { ...DESTRUCTIVE, consented: { readOnly: false, destructive: false } },
    ]);

    expect(tools.map(({ reconsent }) => reconsent)).toStrictEqual([
      ["new"],
      ["write"],
      ["destructive"],
    ]);
    expect(toolsNeedingReview(tools)).toHaveLength(3);
  });

  it("reads an unreadable snapshot as no tools", () => {
    expect(toolsOf({ tools: "nope" })).toStrictEqual([]);
    expect(toolsOf([{ name: "broken" }])).toStrictEqual([]);
  });

  it("counts allowed tools", () => {
    expect(allowedCount(toolsOf([READ, WRITE], ["search_issues", "create_issue"]))).toBe(2);
  });
});

describe("approvalFor", () => {
  it.each(STORED_CHOICES)("stores %j set to %s as %s", (annotations, ask, approval) => {
    expect(singleTool(annotations, "default").approvalFor[ask]).toBe(approval);
  });

  it.each(STORED_CHOICES.filter(([annotations]) => annotations !== DESTRUCTIVE_HINTS))(
    "shows %j set to %s back as the same choice once saved",
    (annotations, ask) => {
      const saved = singleTool(annotations, singleTool(annotations, "default").approvalFor[ask]);

      expect(saved.ask).toBe(ask);
    },
  );
});

describe("approvalPayloadOf", () => {
  const read = toolNamed("search_issues");
  const write = toolNamed("create_issue");
  const destructive = toolNamed("delete_issue");

  it("keeps a stored override nobody touched", () => {
    expect(approvalPayloadOf({ tool: write, ask: Option.none() })).toStrictEqual(
      Option.some({ tool: "create_issue", approval: "never" }),
    );
    expect(approvalPayloadOf({ tool: destructive, ask: Option.none() })).toStrictEqual(
      Option.some({ tool: "delete_issue", approval: "always" }),
    );
  });

  it("omits tools that use the default", () => {
    expect(approvalPayloadOf({ tool: read, ask: Option.none() })).toStrictEqual(Option.none());
    expect(approvalPayloadOf({ tool: write, ask: Option.some("ask") })).toStrictEqual(
      Option.none(),
    );
  });

  it("writes the override for a changed choice", () => {
    expect(approvalPayloadOf({ tool: read, ask: Option.some("ask") })).toStrictEqual(
      Option.some({ tool: "search_issues", approval: "always" }),
    );
  });

  it("stores never for an open-world read tool set to run without asking", () => {
    const openRead = singleTool(READ_UNHINTED, "default");

    expect(openRead.ask).toBe("ask");
    expect(approvalPayloadOf({ tool: openRead, ask: Option.some("auto") })).toStrictEqual(
      Option.some({ tool: "search_issues", approval: "never" }),
    );
  });
});
