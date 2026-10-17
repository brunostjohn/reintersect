import type { TranscriptPart } from "@reintersect/database/agentTranscript";
import type { StoredItemOutputLoader } from "./itemDetail";
import { transcriptItemId } from "@reintersect/database/agentTranscript";
import { cleanup, render } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { STORY_ITEMS, storyExecutePart } from "./connectorItemFixtures";
import { retainPart } from "./itemDetail";
import MultiExecuteStoryHost from "./MultiExecuteStoryHost.svelte";

vi.mock("$app/state", () => ({
  page: { url: new URL("https://app.reintersect.com/agents/conversation-story"), state: {} },
}));

class ResizeObserverMock {
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();
}

const TOOL_CALL_ID = "call_d4e07f9e011b4ddbb69a2952ab633c93";

const STORY_ITEM_ID = transcriptItemId("storedoutputmessage", 1);

const USING = "Using list issues in Linear…";

const USED = "Used list issues in Linear.";

const SETTLED = storyExecutePart({ toolCallId: TOOL_CALL_ID, items: [STORY_ITEMS.listIssues] });

const STREAMING = storyExecutePart({
  toolCallId: TOOL_CALL_ID,
  items: [STORY_ITEMS.listIssuesRunning],
  preliminary: true,
});

const CALLED = {
  type: SETTLED.type,
  toolCallId: TOOL_CALL_ID,
  state: "input-available",
  input: SETTLED.input,
};

const pending = () => new Promise<unknown>(() => undefined);

const chainText = () => document.body.textContent?.replace(/\s+/gu, " ") ?? "";

const renderCall = (part: { readonly toolCallId: string }) =>
  render(MultiExecuteStoryHost, {
    props: { part, load: vi.fn<StoredItemOutputLoader>(pending) },
  });

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", ResizeObserverMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("a connector call settling", () => {
  it("flips its one row from Using to Used when the result lands", async () => {
    const view = renderCall(CALLED);

    expect(chainText()).toContain(USING);

    await view.rerender({ part: STREAMING });

    expect(chainText()).toContain(USING);

    await view.rerender({ part: SETTLED });

    expect(chainText()).toContain(USED);
    expect(chainText()).not.toContain("Using");
  });

  it.each([
    ["called", CALLED],
    ["still streaming", STREAMING],
  ])("reads Used when its live part handed over while %s", (_moment, handedOver) => {
    retainPart(STORY_ITEM_ID, handedOver as unknown as TranscriptPart);

    renderCall(SETTLED);

    expect(chainText()).toContain(USED);
    expect(chainText()).not.toContain("Using");
  });
});
