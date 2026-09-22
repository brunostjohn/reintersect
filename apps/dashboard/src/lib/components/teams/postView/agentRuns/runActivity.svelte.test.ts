import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import { describe, expect, it } from "vitest";
import {
  getBlockedLine,
  getLatestActivity,
  getPendingClientTool,
  getRunDurationMs,
  getRunFacts,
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

describe("getRunFacts", () => {
  it("aggregates tool calls across every chain part of the message", () => {
    const facts = getRunFacts(
      message([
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
    );

    expect(facts).toStrictEqual({
      totalCalls: 3,
      toolSlugs: ["LINEAR_CREATE_ISSUE", "LINEAR_LIST_ISSUES", "LINEAR_CREATE_ISSUE"],
      connectedSlugs: ["gmail"],
      questionCount: 1,
    });
  });

  it("is empty without a message", () => {
    expect(getRunFacts(undefined)).toStrictEqual({
      totalCalls: 0,
      toolSlugs: [],
      connectedSlugs: [],
      questionCount: 0,
    });
  });
});

describe("getLatestActivity", () => {
  const options = { entries: [], metadataReady: false };

  it("describes the newest chain part once its reasoning is done", () => {
    const activity = getLatestActivity({
      ...options,
      message: message([
        { type: "step-start" },
        reasoning("**The retry ladder**\nBounded backoff", "done"),
      ]),
    });

    expect(activity?.label).toBe("Thought about the retry ladder.");
  });

  it("says nothing about a step that is still running", () => {
    const activity = getLatestActivity({
      ...options,
      message: message([
        { type: "step-start" },
        reasoning("**The retry ladder**\nBounded backoff", "streaming"),
      ]),
    });

    expect(activity).toBeUndefined();
  });

  it("keeps describing the last finished step while the next one runs", () => {
    const activity = getLatestActivity({
      ...options,
      message: message([
        { type: "step-start" },
        reasoning("**The retry ladder**\nBounded backoff", "done"),
        reasoning("**Rate limits**\nToken bucket", "streaming"),
      ]),
    });

    expect(activity?.label).toBe("Thought about the retry ladder.");
  });

  it("ignores a trailing text part so the caller falls back to the working line", () => {
    expect(
      getLatestActivity({
        ...options,
        message: message([
          { type: "step-start" },
          { type: "text", text: "Hello", state: "streaming" },
        ]),
      }),
    ).toBeUndefined();
    expect(getLatestActivity({ ...options, message: undefined })).toBeUndefined();
  });

  it("describes a tool call with the providers it was given", () => {
    const activity = getLatestActivity({
      message: message([{ type: "step-start" }, multiExecute(["LINEAR_CREATE_ISSUE"])]),
      entries: [
        {
          toolSlug: "LINEAR_CREATE_ISSUE",
          metadata: { toolkitSlug: "linear", name: "Linear" },
        },
      ],
      metadataReady: true,
    });

    expect(activity?.label).toContain("Linear");
  });

  it("shows coding-tool progress in an Execute run card", () => {
    const activity = getLatestActivity({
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

    expect(activity).toStrictEqual({
      icon: { type: "github" },
      label: "Opened reintersect/reintersect.",
    });
  });

  it("still describes a retired CaptureScreenshot step from a saved run", () => {
    const activity = getLatestActivity({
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

    expect(activity).toStrictEqual({ icon: { type: "upload" }, label: "Captured a screenshot." });
  });

  it("describes a browser step in an Execute run card", () => {
    const activity = getLatestActivity({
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

    expect(activity).toStrictEqual({ icon: { type: "pointer" }, label: "Clicked New agent." });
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

describe("getPendingClientTool", () => {
  const pending = (type: string, toolCallId: string) => ({
    type,
    toolCallId,
    state: "input-available",
    input: { questions: [], toolkitSlug: "linear", purpose: "file the follow-up" },
  });

  it("takes the oldest pending tool, matching every other consumer", () => {
    expect(
      getPendingClientTool(
        message([
          pending("tool-createConnection", "connect-1"),
          pending("tool-multiChoice", "ask-1"),
        ]),
      )?.toolCallId,
    ).toBe("connect-1");
  });

  it("ignores client tools that already have their answer", () => {
    expect(
      getPendingClientTool(
        message([
          {
            type: "tool-multiChoice",
            toolCallId: "ask-1",
            state: "output-available",
            input: { questions: [] },
            output: { answers: [] },
          },
        ]),
      ),
    ).toBeUndefined();
  });

  it("ignores a server tool that is merely mid-call", () => {
    expect(
      getPendingClientTool(
        message([
          { type: "tool-SearchConnectorTools", toolCallId: "search-1", state: "input-available" },
        ]),
      ),
    ).toBeUndefined();
  });
});

describe("getBlockedLine", () => {
  it("prefers the resolved app name over the raw slug", () => {
    const part = {
      type: "tool-createConnection",
      toolCallId: "connect-1",
      state: "input-available",
      input: { toolkitSlug: "linear", purpose: "file the follow-up" },
    } as unknown as Parameters<typeof getBlockedLine>[0]["part"];

    expect(getBlockedLine({ part, toolkitName: "Linear" }).text).toBe("Needs access to Linear");
    expect(getBlockedLine({ part, toolkitName: undefined }).text).toBe("Needs access to linear");
  });

  it("keys a connection on its slug so a late app name does not read as new", () => {
    const part = {
      type: "tool-createConnection",
      toolCallId: "connect-1",
      state: "input-available",
      input: { toolkitSlug: "linear", purpose: "file the follow-up" },
    } as unknown as Parameters<typeof getBlockedLine>[0]["part"];

    expect(getBlockedLine({ part, toolkitName: undefined }).key).toBe(
      getBlockedLine({ part, toolkitName: "Linear" }).key,
    );
  });
});
