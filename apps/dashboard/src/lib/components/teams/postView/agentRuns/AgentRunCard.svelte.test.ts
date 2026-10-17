import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type {
  TranscriptLatestActivity,
  TranscriptPendingClientTool,
  TranscriptSummary,
} from "@reintersect/database/agentTranscript";
import type { ConversationType } from "@reintersect/database/browser";
import type { ExecuteRun, RunWaitingApproval } from "./types";
import { blobatarHue } from "@reintersect/ui";
import { cleanup, render, screen } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { turnStateFixture } from "$lib/story/turnStateFixtures";
import AgentRunCardTestHost from "./AgentRunCardTestHost.svelte";
import { POP_IN_DURATION_MS, POP_OUT_DURATION_MS } from "./PopInLine.svelte";

const streamed = vi.hoisted(() => ({ message: undefined as unknown }));

vi.mock("$app/paths", () => ({ resolve: (path: string) => path }));
vi.mock("./runStreamWatcher.svelte", () => ({
  useRunStreamWatch: () => ({
    get message() {
      return streamed.message;
    },
    attempts: 0,
  }),
}));
vi.mock("$lib/components/agents/parts/useToolProviders.svelte", () => ({
  useToolProviders: (slugs: () => string[]) => ({
    get ready() {
      return slugs().length > 0;
    },
    get providers() {
      return slugs().length > 0 ? [{ toolkitSlug: "linear", name: "Linear" }] : [];
    },
    get entries() {
      return slugs().map((toolSlug) => ({
        toolSlug,
        metadata: { toolkitSlug: "linear", name: "Linear" },
      }));
    },
  }),
}));
vi.mock("$lib/components/agents/parts/useToolkitNames.svelte", () => ({
  useToolkitNames: (slugs: () => string[]) => ({
    get names() {
      return slugs().flatMap((slug) => (slug === "linear" ? ["Linear"] : []));
    },
    get connectedNames() {
      return slugs().flatMap((slug) => (slug === "linear" ? ["Linear"] : []));
    },
    nameFor: (slug: string) => (slug === "linear" ? "Linear" : undefined),
  }),
}));
vi.mock("$lib/components/agents/hooks/useGenerationControl.svelte", () => ({
  useGenerationControl: () => ({
    isGenerating: false,
    isPending: false,
    isStopping: false,
    stop: vi.fn(),
  }),
}));

const NOW = 1_700_000_000_000;

const message = (parts: unknown[], timing?: unknown) =>
  ({
    id: "assistant-1",
    role: "assistant",
    parts,
    ...(timing === undefined ? {} : { metadata: { timing } }),
  }) as unknown as AgentUIMessage;

interface StoredAssistantMessage {
  message: AgentUIMessage;
  transcriptSummary: TranscriptSummary;
}

const stored = (
  overrides: Partial<TranscriptSummary> = {},
  timing?: unknown,
): StoredAssistantMessage => ({
  message: message([], timing),
  transcriptSummary: {
    partCount: 1,
    stepCount: 1,
    lastSegment: null,
    chainCount: 1,
    pendingClientTools: [],
    outcome: null,
    latestProgress: null,
    latestActivity: null,
    citations: [],
    inlineAttachmentIds: [],
    fileChangeFingerprints: [],
    facts: { toolCalls: [], connectedSlugs: [], questionCount: 0 },
    lastText: null,
    ...overrides,
  },
});

const run = ({
  ongoingStreamId = null,
  generationRequestedAt = null,
  hasError = false,
  ...overrides
}: Partial<{
  conversationType: ConversationType;
  ongoingStreamId: string | null;
  generationRequestedAt: number | null;
  hasError: boolean;
  modelProvider: string | null;
  modelId: string | null;
  assistantMessages: StoredAssistantMessage[];
  toolApprovals: RunWaitingApproval[];
}> = {}) =>
  ({
    id: "conversation-1",
    memberId: "member-1",
    member: { user: { firstName: "Ada", lastName: "Lovelace", image: null, name: null } },
    conversationType: "reintersect",
    modelProvider: "OpenAICodex",
    modelId: "gpt-5.1-codex",
    reasoningEffort: null,
    mutes: undefined,
    createdAt: NOW - 5000,
    ...turnStateFixture({
      id: "conversation-1",
      ongoingStreamId,
      generationRequestedAt,
      hasError,
    }),
    assistantMessages: [],
    toolApprovals: [],
    ...overrides,
  }) as unknown as ExecuteRun;

const executeWaitingOn = (result: Record<string, unknown>) =>
  message([
    {
      type: "tool-ExecuteConnectorTools",
      toolCallId: "execute-1",
      state: "output-available",
      preliminary: true,
      input: { tools: [{ tool_slug: "mcp_linear__create_issue", arguments: {} }] },
      output: {
        data: {
          results: [
            {
              index: 0,
              source: "mcp",
              connector: { id: "connector-linear", name: "Linear" },
              ...result,
            },
          ],
        },
      },
    },
  ]);

const RETRY_LADDER_ACTIVITY: TranscriptLatestActivity = {
  partIndex: 1,
  preview: {
    type: "reasoning",
    text: "**The retry ladder**",
    state: "done",
    headed: true,
    empty: false,
    hasDetail: true,
  },
};

const shimmering = () => [...document.querySelectorAll(".shimmer")].map((node) => node.textContent);

const blockedOn = (tool: TranscriptPendingClientTool) =>
  run({ assistantMessages: [stored({ pendingClientTools: [tool] })] });

const statusText = () => screen.getByRole("status").textContent;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  streamed.message = undefined;
});

afterEach(() => {
  cleanup();
  vi.clearAllTimers();
  vi.useRealTimers();
});

describe("AgentRunCard", () => {
  it("links to the conversation and keeps the presser and model on the row", () => {
    render(AgentRunCardTestHost, { run: run() });

    const link = screen.getByRole("link");
    expect(link.getAttribute("href")).toBe("/agents/conversation-1");
    expect(link.getAttribute("title")).toBe("Ada Lovelace · GPT-5.1 Codex");
    expect(link.textContent).toContain("Ada Lovelace");
    expect(document.querySelector("[data-agent-kind]")).toBeNull();
  });

  it("names a Claude Code run's agent in place of the provider mark", () => {
    render(AgentRunCardTestHost, {
      run: run({
        conversationType: "claudeCode",
        modelProvider: "AnthropicClaudeCode",
        modelId: "claude-opus-5-5",
      }),
    });

    const link = screen.getByRole("link");

    expect(link.getAttribute("title")).toBe("Ada Lovelace · Claude Code · Opus 5.5");
    expect(link.querySelector("[data-agent-kind]")?.textContent).toContain("Claude Code");
    expect(screen.getAllByTitle("Claude icon")).toHaveLength(1);
  });

  it("names a Codex run's agent", () => {
    render(AgentRunCardTestHost, { run: run({ conversationType: "codex" }) });

    expect(screen.getByRole("link").querySelector("[data-agent-kind]")?.textContent).toContain(
      "Codex",
    );
  });

  it("beams while the run is live and stops once it settles", () => {
    const { rerender } = render(AgentRunCardTestHost, {
      run: run({ ongoingStreamId: "stream-1" }),
    });

    expect(document.querySelector("[data-beam][data-active]")).not.toBeNull();

    rerender({ run: run({ ongoingStreamId: null }) });
    expect(document.querySelector("[data-beam][data-active]")).toBeNull();
  });

  it("shimmers while queued", () => {
    render(AgentRunCardTestHost, { run: run({ generationRequestedAt: NOW - 1000 }) });

    expect(screen.getByRole("link").getAttribute("data-run-phase")).toBe("queued");
    expect(shimmering()).toStrictEqual(["Starting…"]);
  });

  it("shows the newest finished reasoning line from the live stream", () => {
    streamed.message = message([
      { type: "step-start", startedAt: NOW - 3000 },
      { type: "reasoning", text: "**The retry ladder**\nBounded backoff", state: "done" },
    ]);
    render(AgentRunCardTestHost, { run: run({ ongoingStreamId: "stream-1" }) });

    expect(screen.getByRole("link").getAttribute("data-run-phase")).toBe("running");
    expect(shimmering()).toStrictEqual(["Thought about the retry ladder."]);
  });

  it("shows the persisted progress line until the live stream catches up", () => {
    render(AgentRunCardTestHost, {
      run: run({
        ongoingStreamId: "stream-1",
        assistantMessages: [
          stored({
            latestProgress: { anchor: 2, update: "**Linear** has no Platform team. Falling back." },
          }),
        ],
      }),
    });

    expect(screen.getByRole("link").getAttribute("data-run-phase")).toBe("running");
    expect(shimmering()).toStrictEqual(["Linear has no Platform team."]);
  });

  it("describes the persisted step on a card that is not watching the stream", () => {
    render(AgentRunCardTestHost, {
      live: false,
      run: run({
        ongoingStreamId: "stream-1",
        assistantMessages: [stored({ latestActivity: RETRY_LADDER_ACTIVITY })],
      }),
    });

    expect(screen.getByRole("link").getAttribute("data-run-phase")).toBe("running");
    expect(statusText()).toContain("Thought about the retry ladder.");
    expect(statusText()).not.toContain("Starting");
  });

  it("seeds a live card from the persisted step until the replay has one", () => {
    streamed.message = message([{ type: "step-start", startedAt: NOW - 3000 }]);
    render(AgentRunCardTestHost, {
      run: run({
        ongoingStreamId: "stream-1",
        assistantMessages: [stored({ latestActivity: RETRY_LADDER_ACTIVITY })],
      }),
    });

    expect(shimmering()).toStrictEqual(["Thought about the retry ladder."]);
  });

  it("holds at Starting and ticks the elapsed time beside it", async () => {
    streamed.message = message(
      [
        { type: "step-start", startedAt: NOW - 3000 },
        { type: "text", text: "Half", state: "streaming" },
      ],
      { startedAt: NOW - 3000, steps: [] },
    );
    render(AgentRunCardTestHost, { run: run({ ongoingStreamId: "stream-1" }) });

    expect(shimmering()[0]).toBe("Starting\u2026");
    expect(statusText()).toContain("3s");

    await vi.advanceTimersByTimeAsync(2000);

    expect(shimmering()[0]).toBe("Starting\u2026");
    expect(statusText()).toContain("5s");
  });

  it("shows the question it is waiting on", () => {
    render(AgentRunCardTestHost, {
      run: blockedOn({
        type: "tool-multiChoice",
        toolCallId: "ask-1",
        input: { questions: [{ title: "Which repo should I open the PR in?", replies: [] }] },
      }),
    });

    expect(screen.getByRole("link").getAttribute("data-run-phase")).toBe("awaiting");
    expect(statusText()).toContain("Which repo should I open the PR in?");
    expect(shimmering()).toStrictEqual([]);
  });

  it("falls back to a bare question when the tool sent none", () => {
    render(AgentRunCardTestHost, {
      run: blockedOn({ type: "tool-multiChoice", toolCallId: "ask-1", input: { questions: [] } }),
    });

    expect(screen.getByRole("link").getAttribute("data-run-phase")).toBe("awaiting");
    expect(statusText()).toContain("Has a question");
  });

  it("names the app it needs access to", () => {
    render(AgentRunCardTestHost, {
      run: blockedOn({
        type: "tool-createConnection",
        toolCallId: "connect-1",
        input: { toolkitSlug: "linear", purpose: "file the follow-up" },
      }),
    });

    expect(screen.getByRole("link").getAttribute("data-run-phase")).toBe("awaiting");
    expect(statusText()).toContain("Needs access to Linear");
  });

  it("uses the raw slug until the app name resolves", () => {
    render(AgentRunCardTestHost, {
      run: blockedOn({
        type: "tool-createConnection",
        toolCallId: "connect-1",
        input: { toolkitSlug: "github", purpose: "open a pull request" },
      }),
    });

    expect(statusText()).toContain("Needs access to github");
  });

  it("waits on a pending approval row even while the stream is live", () => {
    render(AgentRunCardTestHost, {
      run: run({
        ongoingStreamId: "stream-1",
        toolApprovals: [{ id: "approval-1", status: "Pending", expiresAt: NOW + 60_000 }],
      }),
    });

    expect(screen.getByRole("link").getAttribute("data-run-phase")).toBe("awaiting");
    expect(statusText()).toContain("Waiting for approval");
    expect(shimmering()).toStrictEqual([]);
  });

  it("names the execute item that waits on the member's approval", () => {
    streamed.message = executeWaitingOn({
      status: "approval-requested",
      approval: {
        approvalId: "approval-1",
        expiresAt: new Date(NOW + 60_000).toISOString(),
        summary: {
          appName: "Linear",
          toolTitle: "Create issue",
          summary: "Creates an issue.",
          arguments: [],
          destructive: false,
        },
      },
    });
    render(AgentRunCardTestHost, { run: run({ ongoingStreamId: "stream-1" }) });

    expect(screen.getByRole("link").getAttribute("data-run-phase")).toBe("awaiting");
    expect(statusText()).toContain("Waiting for approval to run Create issue");
  });

  it("names the app an execute item is waiting on for input", () => {
    streamed.message = executeWaitingOn({
      status: "input-requested",
      input: {
        status: "input-requested",
        requestId: "input-1",
        connectorId: "connector-linear",
        connectorName: "Linear",
        toolTitle: "Create issue",
        memberId: "member-1",
        requests: [{ key: "team", method: "elicitation/create" }],
        expiresAt: NOW + 60_000,
      },
    });
    render(AgentRunCardTestHost, { run: run({ ongoingStreamId: "stream-1" }) });

    expect(screen.getByRole("link").getAttribute("data-run-phase")).toBe("awaiting");
    expect(statusText()).toContain("Waiting for an answer to Linear");
  });

  it("names the connection an execute item is waiting on", () => {
    streamed.message = executeWaitingOn({
      status: "connection-required",
      connection: { connectorId: "connector-linear" },
    });
    render(AgentRunCardTestHost, { run: run({ ongoingStreamId: "stream-1" }) });

    expect(screen.getByRole("link").getAttribute("data-run-phase")).toBe("awaiting");
    expect(statusText()).toContain("Needs access to Linear");
  });

  it("keeps running once the execute item no longer waits", () => {
    streamed.message = executeWaitingOn({ status: "running" });
    render(AgentRunCardTestHost, { run: run({ ongoingStreamId: "stream-1" }) });

    expect(screen.getByRole("link").getAttribute("data-run-phase")).toBe("running");
  });

  it("prefers the agents own words over a generated activity line", () => {
    streamed.message = message([
      { type: "step-start", startedAt: NOW - 3000 },
      { type: "reasoning", text: "**The retry ladder**\nBounded backoff", state: "done" },
      {
        type: "tool-ReportProgress",
        toolCallId: "up-1",
        state: "output-available",
        input: { update: "**Linear** has no Platform team. Falling back to Engineering." },
        output: { acknowledged: true },
      },
    ]);
    render(AgentRunCardTestHost, { run: run({ ongoingStreamId: "stream-1" }) });

    expect(shimmering()).toStrictEqual(["Linear has no Platform team."]);
  });

  it("closes with the sentence the agent wrote, until the next turn drops it", () => {
    const settled = (overrides: Partial<TranscriptSummary>) =>
      run({ assistantMessages: [stored(overrides)] });

    const { rerender } = render(AgentRunCardTestHost, {
      run: settled({
        outcome: {
          anchor: 1,
          kind: "complete",
          sentence: "Filed three Linear issues for the retry ladder.",
        },
      }),
    });

    const link = screen.getByRole("link");
    expect(link.getAttribute("data-run-outcome")).toBe("complete");
    expect(screen.getByRole("status").textContent).toContain(
      "Filed three Linear issues for the retry ladder.",
    );

    rerender({ run: settled({ outcome: null }) });

    expect(screen.getByRole("link").getAttribute("data-run-outcome")).toBeNull();
    expect(screen.getByRole("status").textContent).toContain("Done.");
  });

  it("marks a reported failure as an alert without calling the run broken", () => {
    render(AgentRunCardTestHost, {
      run: run({
        assistantMessages: [
          stored({
            outcome: {
              anchor: 0,
              kind: "failed",
              sentence: "The Linear workspace has no Platform team.",
            },
          }),
        ],
      }),
    });

    const link = screen.getByRole("link");
    expect(link.getAttribute("data-run-phase")).toBe("settled");
    expect(link.getAttribute("data-run-outcome")).toBe("failed");
    expect(screen.getByRole("alert").textContent).toContain(
      "The Linear workspace has no Platform team.",
    );
  });

  it("reports a failure with its duration", () => {
    render(AgentRunCardTestHost, {
      run: run({
        hasError: true,
        assistantMessages: [
          stored(
            {},
            {
              startedAt: NOW - 40_000,
              finishedAt: NOW,
              steps: [{ startedAt: NOW - 40_000, finishedAt: NOW }],
            },
          ),
        ],
      }),
    });

    expect(screen.getByRole("alert").textContent).toContain("Failed after 40s.");
  });

  it("summarises a settled run with its duration and the apps it used", () => {
    render(AgentRunCardTestHost, {
      run: run({
        assistantMessages: [
          stored(
            {
              facts: {
                toolCalls: [{ slug: "LINEAR_CREATE_ISSUE", count: 7 }],
                connectedSlugs: [],
                questionCount: 0,
              },
              lastText: "Filed them.",
            },
            {
              startedAt: NOW - 72_000,
              finishedAt: NOW,
              steps: [{ startedAt: NOW - 72_000, finishedAt: NOW }],
            },
          ),
        ],
      }),
    });

    expect(screen.getByRole("link").getAttribute("data-run-phase")).toBe("settled");
    expect(screen.getByRole("status").textContent).toContain(
      "Done in 1m 12s. Used Linear 7 times.",
    );
    expect(shimmering()).toStrictEqual([]);
  });

  it("summarises a settled Claude Code run with its web searches and subagents", () => {
    render(AgentRunCardTestHost, {
      run: run({
        conversationType: "claudeCode",
        assistantMessages: [
          stored(
            {
              facts: {
                toolCalls: [],
                connectedSlugs: [],
                questionCount: 0,
                subagentCount: 2,
                webSearchCount: 3,
              },
            },
            {
              startedAt: NOW - 72_000,
              finishedAt: NOW,
              steps: [{ startedAt: NOW - 72_000, finishedAt: NOW }],
            },
          ),
        ],
      }),
    });

    expect(screen.getByRole("status").textContent).toContain(
      "Done in 1m 12s. Searched the web 3 times. Ran 2 subagents.",
    );
  });

  it("keeps the post surface fill on the state line by default", () => {
    render(AgentRunCardTestHost, { run: run() });

    const stateLine = screen.getByRole("status");

    expect(stateLine.classList.contains("bg-muted/50")).toBe(true);
    expect(stateLine.classList.contains("bg-muted")).toBe(false);
  });

  it("paints the active row with the card fill by default", () => {
    render(AgentRunCardTestHost, { run: run({ ongoingStreamId: "stream-1" }) });

    expect(document.querySelector("[data-run-row]")?.classList.contains("bg-card")).toBe(true);
  });

  it("fills the reply row with the opaque thread surface so the beam glow cannot bleed in", () => {
    render(AgentRunCardTestHost, {
      run: run({ ongoingStreamId: "stream-1" }),
      surface: "reply",
    });

    const row = document.querySelector("[data-run-row]");

    expect(row?.classList.contains("bg-[var(--thread-surface,hsl(var(--background)))]")).toBe(true);
    expect(row?.className).not.toMatch(/(^|\s|:)bg-muted\/40/);
  });

  it("keeps the menu button visible without hovering", () => {
    render(AgentRunCardTestHost, { run: run() });

    const menu = screen.getByRole("button", { name: /run actions/i });

    expect(menu.getAttribute("data-run-menu")).not.toBeNull();
    expect(menu.className).not.toMatch(/opacity-0/);
  });

  it("anchors the beam on the agent's own colour", () => {
    render(AgentRunCardTestHost, { run: run({ ongoingStreamId: "stream-1" }) });

    // Mirrors PALETTE_CENTER_HUE.ocean in BorderBeam, so a drift there fails here first.
    const rotation = blobatarHue("conversation-1") - 237;

    expect(document.querySelector("[data-beam]")?.getAttribute("style")).toContain(
      `--beam-hue-base: ${rotation}deg`,
    );
  });

  it("pops the line in when the run reaches a new state", async () => {
    const { rerender } = render(AgentRunCardTestHost, {
      run: run({ generationRequestedAt: NOW - 1000 }),
    });

    expect(document.querySelector(".pop-in")).toBeNull();

    await rerender({ run: run() });
    await tick();

    expect(document.querySelector(".pop-in")).not.toBeNull();
  });

  it("returns the shimmer to the new line once the cascade lands", async () => {
    const { rerender } = render(AgentRunCardTestHost, { run: run() });

    expect(shimmering()).toStrictEqual([]);

    await rerender({ run: run({ generationRequestedAt: NOW - 1000 }) });
    await tick();

    expect(document.querySelector(".pop-in")).not.toBeNull();

    await vi.advanceTimersByTimeAsync(POP_OUT_DURATION_MS + POP_IN_DURATION_MS);

    expect(document.querySelector(".pop-in")).toBeNull();
    expect(shimmering()).toStrictEqual(["Starting\u2026"]);
  });

  it("leaves the line alone while only the elapsed seconds tick", async () => {
    streamed.message = message(
      [
        { type: "step-start", startedAt: NOW - 3000 },
        { type: "text", text: "Half", state: "streaming" },
      ],
      { startedAt: NOW - 3000, steps: [] },
    );
    render(AgentRunCardTestHost, { run: run({ ongoingStreamId: "stream-1" }) });

    await vi.advanceTimersByTimeAsync(2000);

    expect(shimmering()[0]).toBe("Starting\u2026");
    expect(statusText()).toContain("5s");
    expect(document.querySelector(".pop-in")).toBeNull();
  });
});
