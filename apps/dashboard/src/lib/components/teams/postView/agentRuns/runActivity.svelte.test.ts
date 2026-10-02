import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type {
  TranscriptLatestActivity,
  TranscriptPart,
  TranscriptPendingClientTool,
  TranscriptSummary,
} from "@reintersect/database/agentTranscript";
import { m } from "@reintersect/copy/messages";
import { projectItemPreview } from "@reintersect/database/agentTranscript";
import { describe, expect, it } from "vitest";
import {
  getBlockedLine,
  getPendingConnectionSlug,
  getRunDurationMs,
  getRunFacts,
  getRunningLine,
} from "./runActivity";

const message = (parts: unknown[], timing?: unknown) =>
  ({
    id: "assistant-1",
    role: "assistant",
    parts,
    ...(timing === undefined ? {} : { metadata: { timing } }),
  }) as unknown as AgentUIMessage;

const multiExecute = (slugs: string[]) => ({
  type: "tool-ExecuteConnectorTools",
  toolCallId: `mx-${slugs.join("-")}`,
  state: "output-available",
  input: { tools: slugs.map((tool_slug) => ({ tool_slug, arguments: {} })) },
  output: { results: [] },
});

const reasoning = (text: string, state: "streaming" | "done") => ({
  type: "reasoning",
  text,
  state,
});

const progress = (update: string) => ({
  type: "tool-ReportProgress",
  toolCallId: "up-1",
  state: "output-available",
  input: { update },
  output: { acknowledged: true },
});

const summary = (overrides: Partial<TranscriptSummary> = {}): TranscriptSummary => ({
  partCount: 4,
  stepCount: 2,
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
});

const segment = (kind: "chain" | "update" | "text", anchor: number) => ({
  anchor,
  kind,
  complete: true,
  firstStepIndex: 0,
  lastStepIndex: 0,
  summary: null,
});

describe("getRunFacts", () => {
  it("aggregates tool calls across every chain part of the live message", () => {
    const facts = getRunFacts({
      summary: summary({
        facts: {
          toolCalls: [{ slug: "GMAIL_SEND", count: 9 }],
          connectedSlugs: [],
          questionCount: 0,
        },
      }),
      message: message([
        { type: "step-start" },
        reasoning("**Plan**\nLook things up", "done"),
        multiExecute(["LINEAR_CREATE_ISSUE", "LINEAR_LIST_ISSUES"]),
        { type: "text", text: "Half way", state: "done" },
        { type: "step-start" },
        multiExecute(["LINEAR_CREATE_ISSUE"]),
        {
          type: "tool-multiChoice",
          toolCallId: "ask-1",
          state: "output-available",
          input: { questions: [] },
          output: { answers: [{ question: "Which?", selected: "reply", reply: "A" }] },
        },
        {
          type: "tool-createConnection",
          toolCallId: "cc-1",
          state: "output-available",
          input: { toolkitSlug: "gmail" },
          output: { outcome: "connected", toolkitSlug: "gmail" },
        },
      ]),
    });

    expect(facts).toStrictEqual({
      totalCalls: 3,
      toolSlugs: ["LINEAR_CREATE_ISSUE", "LINEAR_LIST_ISSUES", "LINEAR_CREATE_ISSUE"],
      connectedSlugs: ["gmail"],
      questionCount: 1,
    });
  });

  it("reads the persisted facts once nothing is streaming", () => {
    expect(
      getRunFacts({
        message: message([]),
        summary: summary({
          facts: {
            toolCalls: [
              { slug: "LINEAR_CREATE_ISSUE", count: 2 },
              { slug: "LINEAR_LIST_ISSUES", count: 1 },
            ],
            connectedSlugs: ["gmail"],
            questionCount: 1,
          },
        }),
      }),
    ).toStrictEqual({
      totalCalls: 3,
      toolSlugs: ["LINEAR_CREATE_ISSUE", "LINEAR_CREATE_ISSUE", "LINEAR_LIST_ISSUES"],
      connectedSlugs: ["gmail"],
      questionCount: 1,
    });
  });

  it("is empty without a message or a summary", () => {
    expect(getRunFacts({ message: undefined, summary: undefined })).toStrictEqual({
      totalCalls: 0,
      toolSlugs: [],
      connectedSlugs: [],
      questionCount: 0,
    });
  });
});

describe("getRunningLine from the live stream", () => {
  const options = { entries: [], metadataReady: false, summary: undefined };

  it("describes the newest chain part once its reasoning is done", () => {
    const line = getRunningLine({
      ...options,
      message: message([
        { type: "step-start" },
        reasoning("**The retry ladder**\nBounded backoff", "done"),
      ]),
    });

    expect(line).toBe("Thought about the retry ladder.");
  });

  it("says nothing about a step that is still running", () => {
    const line = getRunningLine({
      ...options,
      message: message([
        { type: "step-start" },
        reasoning("**The retry ladder**\nBounded backoff", "streaming"),
      ]),
    });

    expect(line).toBeUndefined();
  });

  it("keeps describing the last finished step while the next one runs", () => {
    const line = getRunningLine({
      ...options,
      message: message([
        { type: "step-start" },
        reasoning("**The retry ladder**\nBounded backoff", "done"),
        reasoning("**Rate limits**\nToken bucket", "streaming"),
      ]),
    });

    expect(line).toBe("Thought about the retry ladder.");
  });

  it("ignores a trailing text part so the caller falls back to the working line", () => {
    expect(
      getRunningLine({
        ...options,
        message: message([
          { type: "step-start" },
          { type: "text", text: "Hello", state: "streaming" },
        ]),
      }),
    ).toBeUndefined();
    expect(getRunningLine({ ...options, message: undefined })).toBeUndefined();
  });

  it("describes a tool call with the providers it was given", () => {
    const line = getRunningLine({
      summary: undefined,
      message: message([{ type: "step-start" }, multiExecute(["LINEAR_CREATE_ISSUE"])]),
      entries: [
        {
          toolSlug: "LINEAR_CREATE_ISSUE",
          metadata: { toolkitSlug: "linear", name: "Linear" },
        },
      ],
      metadataReady: true,
    });

    expect(line).toContain("Linear");
  });

  it("shows coding-tool progress in an Execute run card", () => {
    const line = getRunningLine({
      ...options,
      message: message([
        { type: "step-start" },
        {
          type: "tool-OpenRepository",
          toolCallId: "open-1",
          state: "output-available",
          input: { repositoryId: "repository-1" },
          output: {
            repositoryId: "repository-1",
            fullName: "reintersect/reintersect",
            defaultBranch: "dev",
            branch: "reintersect/add-agent-coding",
            workDir: "/reintersect/sandbox/repositories/reintersect-reintersect",
          },
        },
      ]),
    });

    expect(line).toBe("Opened reintersect/reintersect.");
  });

  it("still describes a retired CaptureScreenshot step from a saved run", () => {
    const line = getRunningLine({
      ...options,
      message: message([
        { type: "step-start" },
        {
          type: "tool-CaptureScreenshot",
          toolCallId: "capture-1",
          state: "output-available",
          input: { url: "https://preview-5173.example.test/agents" },
          output: {
            files: [
              {
                name: "agents",
                attachmentId: "attachment-1",
                fileName: "agents.png",
                mimeType: "image/png",
                fileSize: 2048,
              },
            ],
          },
        },
      ]),
    });

    expect(line).toBe("Captured a screenshot.");
  });

  it("describes a browser step in an Execute run card", () => {
    const line = getRunningLine({
      ...options,
      message: message([
        { type: "step-start" },
        {
          type: "tool-BrowserClick",
          toolCallId: "click-1",
          state: "output-available",
          input: { ref: "e7", element: "New agent" },
          output: { url: "http://127.0.0.1:5173/agents", title: "Agents" },
        },
      ]),
    });

    expect(line).toBe("Clicked New agent.");
  });
});

describe("getRunDurationMs", () => {
  it("sums closed steps from the message timing", () => {
    expect(
      getRunDurationMs({
        message: message([{ type: "step-start", startedAt: 1000 }], {
          startedAt: 1000,
          finishedAt: 9000,
          steps: [
            { startedAt: 1000, finishedAt: 4000 },
            { startedAt: 5000, finishedAt: 9000 },
          ],
        }),
        fallbackStartedAt: 0,
      }),
    ).toBe(7000);
  });

  it("counts from the placeholder anchor while the run is live", () => {
    expect(
      getRunDurationMs({
        message: message([{ type: "step-start", startedAt: 1000 }], { startedAt: 1000, steps: [] }),
        fallbackStartedAt: 0,
        runningAtMs: 13_000,
      }),
    ).toBe(12_000);
  });

  it("falls back to the row's creation time without a message", () => {
    expect(
      getRunDurationMs({ message: undefined, fallbackStartedAt: 500, runningAtMs: 2500 }),
    ).toBe(2000);
  });
});

describe("getRunningLine progress and persisted steps", () => {
  const options = { entries: [], metadataReady: false };

  const latestActivity = (part: unknown, partIndex: number) => ({
    partIndex,
    preview: projectItemPreview({
      partIndex,
      stepIndex: 0,
      segmentAnchor: partIndex,
      hidden: false,
      part: part as TranscriptPart,
    }) as TranscriptLatestActivity["preview"],
  });

  it("reads the first sentence of the newest update in the live stream", () => {
    expect(
      getRunningLine({
        ...options,
        message: message([
          { type: "step-start" },
          reasoning("**Plan**\nLook things up", "done"),
          progress("**Linear** has no Platform team. Falling back to Engineering."),
        ]),
        summary: undefined,
      }),
    ).toBe("Linear has no Platform team.");
  });

  it("gives way to a live step that finished after the update", () => {
    expect(
      getRunningLine({
        ...options,
        message: message([
          { type: "step-start" },
          progress("Reading the thread."),
          reasoning("**The retry ladder**\nBounded backoff", "done"),
        ]),
        summary: summary({ latestProgress: { anchor: 1, update: "Reading the thread." } }),
      }),
    ).toBe("Thought about the retry ladder.");
  });

  it("reads the persisted update until the live stream has parts", () => {
    expect(
      getRunningLine({
        ...options,
        message: message([]),
        summary: summary({
          latestProgress: { anchor: 3, update: "_Drafting_ the timeline. Then filing." },
          lastSegment: segment("update", 3),
        }),
      }),
    ).toBe("Drafting the timeline.");
  });

  it("keeps the persisted update ahead of a text reply that followed it", () => {
    expect(
      getRunningLine({
        ...options,
        message: undefined,
        summary: summary({
          latestProgress: { anchor: 3, update: "Drafting the timeline." },
          lastSegment: segment("text", 4),
        }),
      }),
    ).toBe("Drafting the timeline.");
  });

  it("describes the persisted step once it is newer than the update", () => {
    expect(
      getRunningLine({
        ...options,
        message: undefined,
        summary: summary({
          latestProgress: { anchor: 3, update: "Drafting the timeline." },
          latestActivity: latestActivity(
            reasoning("**The retry ladder**\nBounded backoff", "done"),
            4,
          ),
          lastSegment: segment("chain", 4),
        }),
      }),
    ).toBe("Thought about the retry ladder.");
  });

  it("keeps a newer persisted update ahead of an older persisted step", () => {
    expect(
      getRunningLine({
        ...options,
        message: undefined,
        summary: summary({
          latestProgress: { anchor: 5, update: "Filing the issue." },
          latestActivity: latestActivity(
            reasoning("**The retry ladder**\nBounded backoff", "done"),
            2,
          ),
        }),
      }),
    ).toBe("Filing the issue.");
  });

  it("describes a settled thought that has no heading", () => {
    const line = getRunningLine({
      ...options,
      message: undefined,
      summary: summary({
        latestActivity: latestActivity(reasoning("Weighing options.", "done"), 1),
      }),
    });

    expect(line).toBe(m.agents_activity_reasoning_reasoned());
  });

  it("seeds a live card from the persisted step until the stream has one", () => {
    expect(
      getRunningLine({
        ...options,
        message: message([
          { type: "step-start" },
          reasoning("**Rate limits**\nToken", "streaming"),
        ]),
        summary: summary({
          latestActivity: latestActivity(
            reasoning("**The retry ladder**\nBounded backoff", "done"),
            1,
          ),
        }),
      }),
    ).toBe("Thought about the retry ladder.");
  });

  it("says nothing without a streamed or persisted step", () => {
    expect(getRunningLine({ ...options, message: undefined, summary: summary() })).toBeUndefined();
  });
});

describe("getPendingConnectionSlug", () => {
  const pending = (type: TranscriptPendingClientTool["type"], input: unknown) => ({
    toolCallId: "pending-1",
    type,
    input,
  });

  it("reads the toolkit a pending connection asks for", () => {
    expect(
      getPendingConnectionSlug(
        pending("tool-createConnection", { toolkitSlug: "linear", purpose: "file it" }),
      ),
    ).toBe("linear");
  });

  it("is empty for a question or a connection without a toolkit", () => {
    expect(
      getPendingConnectionSlug(pending("tool-multiChoice", { toolkitSlug: "linear" })),
    ).toBeUndefined();
    expect(getPendingConnectionSlug(pending("tool-createConnection", {}))).toBeUndefined();
    expect(getPendingConnectionSlug(undefined)).toBeUndefined();
  });
});

describe("getBlockedLine", () => {
  const connection = {
    toolCallId: "connect-1",
    type: "tool-createConnection",
    input: { toolkitSlug: "linear", purpose: "file the follow-up" },
  } satisfies TranscriptPendingClientTool;

  it("prefers the resolved app name over the raw slug", () => {
    expect(getBlockedLine({ tool: connection, toolkitName: "Linear" }).text).toBe(
      "Needs access to Linear",
    );
    expect(getBlockedLine({ tool: connection, toolkitName: undefined }).text).toBe(
      "Needs access to linear",
    );
  });

  it("keys a connection on its slug so a late app name does not read as new", () => {
    expect(getBlockedLine({ tool: connection, toolkitName: undefined }).key).toBe(
      getBlockedLine({ tool: connection, toolkitName: "Linear" }).key,
    );
  });

  it("names the first question, or a bare one when the tool sent none", () => {
    const question = (questions: unknown[]) => ({
      toolCallId: "ask-1",
      type: "tool-multiChoice" as const,
      input: { questions },
    });

    expect(
      getBlockedLine({
        tool: question([{ title: "Which repo?", replies: [] }]),
        toolkitName: undefined,
      }).text,
    ).toBe("Which repo?");
    expect(getBlockedLine({ tool: question([]), toolkitName: undefined }).text).toBe(
      "Has a question",
    );
  });
});
