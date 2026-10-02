import type { AllParts } from "$lib/components/agents/parts/types";
import { HARNESS_CLAUDE_TURN_PARTS } from "@reintersect/database/agentFixtures";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/svelte";
import { Array, Option } from "effect";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ChainPartActivity from "$lib/components/agents/parts/ChainPartActivity.svelte";
import CodingToolActivity from "$lib/components/agents/parts/CodingToolActivity.svelte";
import { getCodingToolPart } from "$lib/components/agents/parts/codingActivity";
import HarnessChainTestHost from "./HarnessChainTestHost.test.svelte";
import HarnessStep from "./HarnessStep.svelte";
import HarnessStepTestHost from "./HarnessStepTestHost.test.svelte";
import { normalizeHarnessItem } from "./harnessItems";

class ResizeObserverMock {
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();
}

const LIVE = { live: true };

const tool = (type: string, toolCallId: string, fields: Record<string, unknown>) => ({
  type,
  toolCallId,
  state: "output-available",
  providerExecuted: true,
  ...fields,
});

const WEB_SEARCH = tool("tool-webSearch", "search", {
  input: { query: "svelte 5 runes" },
  output: {
    query: "svelte 5 runes",
    results: [{ content: [{ title: "Runes", url: "https://svelte.dev/blog/runes" }] }],
  },
});

const SUBAGENT = tool("tool-Agent", "agent", {
  input: { description: "Count files", prompt: "Count the files in the sandbox." },
  output: { status: "completed", content: [{ type: "text", text: "There are **4** files." }] },
});

const BACKGROUND_COMMAND = tool("tool-bash", "tick", {
  input: {
    command: "for i in 1 2 3; do echo tick $i; sleep 5; done",
    description: "Run background tick loop",
    run_in_background: true,
  },
  output: { stdout: "", stderr: "", interrupted: false, backgroundTaskId: "b92sw9t6q" },
});

const MCP_TOOL = {
  type: "dynamic-tool",
  toolName: "mcp__linear__get_issue",
  toolCallId: "mcp",
  state: "output-available",
  providerExecuted: true,
  input: { id: "REI-1" },
  output: { title: "Ship the harness" },
};

const FAILED_COMMAND = {
  ...BACKGROUND_COMMAND,
  state: "output-error",
  output: undefined,
  errorText: "spawn failed",
};

const fullStep = (part: unknown) =>
  Option.getOrThrow(
    Array.findFirst(normalizeHarnessItem(part as AllParts, LIVE), (normalized) =>
      normalized.type === "harness-step" ? Option.some(normalized) : Option.none(),
    ),
  );

const labelText = (row: Element) =>
  row.querySelector("[data-activity-icon] + span")?.textContent?.replace(/\s+/g, " ").trim();

const rowFor = (name: string | RegExp) =>
  screen.getAllByText(name, { exact: false })[0]?.closest("[data-part-activity]") ?? null;

const subagentRow = () => screen.getByRole("button", { name: "Ran a subagent to count files." });

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", ResizeObserverMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("harness steps in the chain of thought", () => {
  it("renders a labelled row for every step kind from its preview", () => {
    const { container } = render(HarnessChainTestHost, {
      props: { parts: [WEB_SEARCH, SUBAGENT, BACKGROUND_COMMAND, MCP_TOOL] },
    });
    const rows = [...container.querySelectorAll("[data-part-activity]")];

    expect(rows.map((row) => labelText(row))).toStrictEqual([
      "Searched the web for svelte 5 runes.",
      "Ran a subagent to count files.",
      "Started for i in 1 2 3; do echo tick $i; sleep 5; done in the background.",
      "Used get_issue from linear.",
    ]);
    expect(screen.getByRole("link", { name: /Runes/ })).toBeTruthy();
  });

  it("opens a tool step onto the input and output its detail carries", async () => {
    render(HarnessChainTestHost, { props: { parts: [MCP_TOOL] } });

    await fireEvent.click(screen.getByRole("button", { name: "Used get_issue from linear." }));

    expect(await screen.findByText("Input")).toBeTruthy();
    expect(screen.getByText("Output")).toBeTruthy();
    expect(document.body.textContent).toContain("REI-1");
    expect(document.body.textContent).toContain("Ship the harness");
  });

  it("opens a subagent onto the brief and result its detail carries", async () => {
    render(HarnessChainTestHost, { props: { parts: [SUBAGENT] } });

    await fireEvent.click(subagentRow());

    const detail = document.querySelector("[data-subagent-detail]") as HTMLElement;

    expect(within(detail).getByText("Brief")).toBeTruthy();
    expect(within(detail).getByText("Result")).toBeTruthy();
    expect(await within(detail).findByText(/Count the files in the sandbox/)).toBeTruthy();
  });

  it("keeps a failed step's error behind the row", async () => {
    render(HarnessChainTestHost, { props: { parts: [FAILED_COMMAND] } });

    const row = rowFor("Couldn't start");

    expect(row?.textContent).toContain("in the background.");

    await fireEvent.click(row as HTMLElement);

    expect(await screen.findByText("spawn failed")).toBeTruthy();
  });
});

describe("a harness step built from its preview", () => {
  it("offers the detail it has not loaded yet", () => {
    render(HarnessStepTestHost, { props: { part: SUBAGENT, detail: "loading" } });

    expect(subagentRow().getAttribute("aria-expanded")).toBe("false");
    expect(document.querySelector("[data-subagent-detail]")).toBeNull();
  });

  it("stays shut and busy while the detail loads", async () => {
    render(HarnessStepTestHost, { props: { part: SUBAGENT, detail: "loading" } });

    await fireEvent.click(subagentRow());

    expect(subagentRow().getAttribute("aria-busy")).toBe("true");
    expect(subagentRow().getAttribute("aria-expanded")).toBe("false");
    expect(document.querySelector("[data-subagent-detail]")).toBeNull();
  });

  it("says the detail could not load and offers a retry", async () => {
    render(HarnessStepTestHost, { props: { part: MCP_TOOL, detail: "error" } });

    await fireEvent.click(screen.getByRole("button", { name: "Used get_issue from linear." }));

    expect(screen.getByText("Couldn't load the details.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
    expect(document.querySelector("[data-harness-tool-detail]")).toBeNull();
  });

  it("opens a background command at once when its preview holds everything", async () => {
    const covered = tool("tool-bash", "server", {
      state: "input-available",
      input: { command: "pnpm dev", run_in_background: true },
    });

    render(HarnessStepTestHost, { props: { part: covered, detail: "error" } });

    await fireEvent.click(screen.getByRole("button", { name: /pnpm dev/ }));

    expect(document.querySelector("[data-background-command-detail]")?.textContent).toContain(
      "$ pnpm dev",
    );
    expect(screen.queryByText("Couldn't load the details.")).toBeNull();
  });

  it("never offers a skill's detail", () => {
    const skill = tool("tool-Skill", "skill", {
      input: { skill: "frontend-design" },
      output: { success: true, commandName: "frontend-design" },
    });

    render(HarnessStepTestHost, { props: { part: skill, detail: "loading" } });

    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("harness steps outside a detail scope", () => {
  it("opens a full subagent part straight onto its brief", async () => {
    render(HarnessStep, {
      props: { part: fullStep(SUBAGENT), partIndex: 0, isLast: true, shimmer: false },
    });

    await fireEvent.click(subagentRow());

    expect(await screen.findByText(/Count the files in the sandbox/)).toBeTruthy();
    expect(screen.getByText("Result")).toBeTruthy();
  });

  it("labels a harness step wherever a chain part activity renders", () => {
    render(ChainPartActivity, { props: { part: fullStep(SUBAGENT), shimmer: false } });

    expect(screen.getByText("Ran a subagent to", { exact: false }).textContent).toContain(
      "count files",
    );
  });

  it("shows a lone Claude Code write as the file it created", () => {
    const write = Option.getOrThrow(
      Array.findFirst(HARNESS_CLAUDE_TURN_PARTS, ({ type }) => type === "tool-write"),
    );
    const [normalized] = normalizeHarnessItem(write as unknown as AllParts, LIVE);
    const part = normalized === undefined ? undefined : getCodingToolPart(normalized);

    if (part === undefined) throw new Error("Expected the fixture's write to normalise");

    render(CodingToolActivity, { props: { part, partIndex: 0, isLast: true, shimmer: false } });

    expect(screen.getByRole("button", { name: /Created spike-notes\.md\./ })).toBeTruthy();
    expect(screen.getByText("+1")).toBeTruthy();
  });
});
