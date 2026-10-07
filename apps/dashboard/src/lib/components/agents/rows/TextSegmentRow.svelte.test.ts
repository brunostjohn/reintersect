import type { TranscriptPart } from "@reintersect/database/agentTranscript";
import type { AssistantMessageRow, MessageAttachment } from "$lib/components/agents/model";
import { mainAgentMessagePart } from "@reintersect/database/agentTranscript";
import { cleanup, render, screen } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { STORY_MESSAGE_ID, storyCore, storySegmentRow, storyTurn } from "./segmentRowStoryFixtures";
import Harness from "./TextSegmentRowHarness.test.svelte";

vi.mock("$lib/effect", () => ({
  AgentAttachmentClient: {},
  eq: { mutationOptions: (options: unknown) => options },
}));

vi.mock("@reintersect/zero", () => ({ queries: {} }));

vi.mock("@reintersect/zero-svelte", () => ({
  usePrefetch: () => undefined,
  useZero: () => ({ context: { memberId: "member_1" } }),
  useZeroQuery: () => ({ current: undefined, error: undefined, notFound: true }),
}));

vi.mock("$lib/components/zero", () => ({
  usePrefetch: () => undefined,
  useZero: () => ({ context: { memberId: "member_1" } }),
  useZeroQuery: () => ({ current: undefined, error: undefined, notFound: true }),
}));

vi.mock("$app/navigation", () => ({ goto: vi.fn() }));

vi.mock("$app/paths", () => ({ base: "" }));

vi.mock("$lib/analytics", () => ({ analytics: { capture: vi.fn() } }));

const REPORT: MessageAttachment = {
  id: "attachment_1",
  position: 0,
  fileUpload: {
    id: "file_1",
    fileName: "report.pdf",
    objectUrl: "conversation/message/report.pdf",
    mimeType: "application/pdf",
    fileSize: 4096,
  },
};

const ROW_MESSAGE: AssistantMessageRow = {
  id: STORY_MESSAGE_ID,
  message: {},
  createdAt: 1,
  attachments: [REPORT],
};

const textRow = (assistantMessage?: AssistantMessageRow) =>
  storySegmentRow({
    kind: "text",
    anchor: 9,
    part: {
      type: "text",
      text: 'Here is the report.\n\n<FileDownload attachmentId="file_1" label="Quarterly report" />',
      state: "done",
    },
    ...(assistantMessage === undefined ? {} : { assistantMessage }),
  });

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class ResizeObserverStub {
      observe = vi.fn();
      unobserve = vi.fn();
      disconnect = vi.fn();
    },
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("TextSegmentRow beyond the root window", () => {
  it("resolves an inline attachment from the segment's own message", async () => {
    render(Harness, { core: storyCore, turn: storyTurn(), row: textRow(ROW_MESSAGE) });

    await screen.findByText("report.pdf");

    expect(screen.queryByText("Quarterly report")).toBeNull();
  });

  it("falls back to the generic file card when no message carries the attachment", async () => {
    render(Harness, { core: storyCore, turn: storyTurn(), row: textRow() });

    await screen.findByText("Quarterly report");

    expect(screen.queryByText("report.pdf")).toBeNull();
  });
});

describe("TextSegmentRow malformed data", () => {
  it("keeps a thin row when the segment carries no text part", () => {
    const view = render(Harness, {
      core: storyCore,
      turn: storyTurn(),
      row: storySegmentRow({
        kind: "text",
        anchor: 9,
        part: { type: "reasoning", text: "Not a text part.", state: "done" },
      }),
    });
    const row = view.container.querySelector(".min-h-2");

    expect(row).not.toBeNull();
    expect(row?.textContent?.trim()).toBe("");
  });
});

describe("TextSegmentRow with a message from the main agent", () => {
  const renderText = (part: TranscriptPart) =>
    render(Harness, {
      core: storyCore,
      turn: storyTurn(),
      row: storySegmentRow({ kind: "text", anchor: 0, part }),
    });

  it("attributes the main agent's message instead of passing it off as the subagent's", async () => {
    const view = renderText(mainAgentMessagePart("Count the files."));

    await screen.findByText("Count the files.");

    const block = view.container.querySelector("[data-main-agent-message]");

    expect(block?.getAttribute("aria-labelledby")).toBeTruthy();
    expect(screen.getByText("From the main agent")).toBeTruthy();
  });

  it("leaves the subagent's own text unattributed", async () => {
    const view = renderText({ type: "text", text: "There are 3.", state: "done" });

    await screen.findByText("There are 3.");

    expect(view.container.querySelector("[data-main-agent-message]")).toBeNull();
  });

  it("shows nothing for an empty message from the main agent", () => {
    const view = renderText(mainAgentMessagePart("   "));

    expect(view.container.querySelector("[data-main-agent-message]")).toBeNull();
    expect(screen.queryByText("From the main agent")).toBeNull();
  });
});
