import type { StoredItemOutputLoader } from "./itemDetail";
import { transcriptItemId } from "@reintersect/database/agentTranscript";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  STORY_APPROVALS,
  STORY_FULL_OUTPUT_ID,
  STORY_HARNESS_CUT_PART,
  STORY_ITEMS,
  STORY_TRUNCATED_PART,
  storyExecutePart,
} from "./connectorItemFixtures";
import MultiExecuteStoryHost from "./MultiExecuteStoryHost.svelte";
import { STORED_OUTPUT_PARTS } from "./storedOutputFixtures";

vi.mock("$app/state", () => ({
  page: { url: new URL("https://app.reintersect.com/agents/conversation-story"), state: {} },
}));

class ResizeObserverMock {
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();
}

interface RenderOptions {
  readonly part?: { readonly toolCallId: string };
  readonly detail?: "stored" | "inline" | "error";
  readonly approvals?: ReadonlyArray<{ readonly id: string; readonly status: "Pending" }>;
  readonly opened?: ReadonlyArray<string>;
}

const { nativeConnector, emptyConnector } = STORED_OUTPUT_PARTS;

const pending = () => new Promise<unknown>(() => undefined);

const resolved = () => Promise.resolve<unknown>(nativeConnector.output);

const linearRow = () => screen.getByRole("button", { name: /list issues in Linear/ });

const gmailRow = () => screen.getByRole("button", { name: /send an email in Gmail/ });

const searchRow = () => screen.getByRole("button", { name: /Searched the web for/ });

const sourceLinks = () => screen.queryAllByRole("link", { name: /Getting started with Effect/ });

const summaryCalls = () =>
  Array.from(document.querySelectorAll("[data-stored-output-call]"), (call) => call.textContent);

const detailText = () =>
  Array.from(
    document.querySelectorAll("[data-multi-execute-detail]"),
    (detail) => detail.textContent,
  )
    .join("\n")
    .replace(/\s+/gu, " ");

const renderCalls = (
  load: StoredItemOutputLoader,
  { part, detail, approvals, opened }: RenderOptions = {},
) =>
  render(MultiExecuteStoryHost, {
    props: { part: part ?? nativeConnector, load, detail, approvals, opened },
  });

const STORY_MESSAGE_ID = "storedoutputmessage";

const STORY_PART_INDEX = 1;

const showFullOutput = () => screen.findByRole("button", { name: "Show the full output" });

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", ResizeObserverMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("a native connector call", () => {
  it("keeps one collapsed row per item from the preview tier and fetches nothing", () => {
    const load = vi.fn<StoredItemOutputLoader>(pending);

    renderCalls(load);

    expect(searchRow().textContent).toContain("effect schema decode unknown");
    expect(linearRow().textContent).toContain("Used list issues in Linear.");
    expect(gmailRow()).toBeTruthy();
    expect(sourceLinks()).toHaveLength(1);
    expect(document.querySelector("[data-multi-execute-detail]")).toBeNull();
    expect(load).not.toHaveBeenCalled();
  });

  it("opens a row on its own call's summary and fetches the full output once", async () => {
    const load = vi.fn<StoredItemOutputLoader>(pending);

    renderCalls(load);
    await fireEvent.click(linearRow());

    await waitFor(() => expect(summaryCalls()).toHaveLength(1));
    expect(summaryCalls()[0]).toContain("Linear");
    expect(summaryCalls()[0]).toContain("3 items");
    expect(summaryCalls().join(" ")).not.toMatch(/LINEAR_LIST_ISSUES|GMAIL_SEND_EMAIL/u);
    expect(detailText()).not.toContain("Web search");
    expect(await screen.findByText("Loading the full output…")).toBeTruthy();
    expect(linearRow().getAttribute("aria-busy")).toBe("true");
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("swaps the summary for that row's result once the full output arrives", async () => {
    const load = vi.fn<StoredItemOutputLoader>(resolved);

    renderCalls(load);
    await fireEvent.click(linearRow());

    await waitFor(() => expect(detailText()).toContain('"tool_slug": "LINEAR_LIST_ISSUES"'));
    expect(detailText()).not.toContain('"tool_slug": "GMAIL_SEND_EMAIL"');
    expect(detailText()).not.toContain('"tool_slug": "COMPOSIO_SEARCH_WEB"');
    expect(summaryCalls()).toHaveLength(0);
    expect(linearRow().hasAttribute("aria-busy")).toBe(false);
  });

  it("keeps the summary when the full output fails and loads it on retry", async () => {
    const load = vi
      .fn<StoredItemOutputLoader>()
      .mockRejectedValueOnce(new Error("Output not found"))
      .mockResolvedValueOnce(nativeConnector.output);

    renderCalls(load);
    await fireEvent.click(linearRow());

    expect(await screen.findByText("Couldn't load the full output.")).toBeTruthy();
    expect(summaryCalls()).toHaveLength(1);
    expect(screen.queryByText("Couldn't load the details.")).toBeNull();

    const retry = screen.getByRole("button", { name: "Try again" });

    retry.focus();
    await fireEvent.click(retry);

    expect(document.activeElement).toBe(linearRow());
    await waitFor(() => expect(detailText()).toContain('"tool_slug": "LINEAR_LIST_ISSUES"'));
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("opens a search row on its call and leaves its sources under the row", async () => {
    const load = vi.fn<StoredItemOutputLoader>(pending);

    renderCalls(load);
    await fireEvent.click(searchRow());

    await waitFor(() => expect(summaryCalls()).toHaveLength(1));
    expect(summaryCalls()[0]).toContain("Web search");
    expect(summaryCalls()[0]).toContain("2 items");
    expect(sourceLinks()).toHaveLength(1);
  });

  it("reuses the full output when a second row opens", async () => {
    const load = vi.fn<StoredItemOutputLoader>(resolved);

    renderCalls(load);
    await fireEvent.click(linearRow());
    await waitFor(() => expect(detailText()).toContain('"tool_slug": "LINEAR_LIST_ISSUES"'));

    await fireEvent.click(gmailRow());

    await waitFor(() => expect(detailText()).toContain('"tool_slug": "GMAIL_SEND_EMAIL"'));
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("opens a call that came back empty on its summary", async () => {
    const load = vi.fn<StoredItemOutputLoader>(pending);

    renderCalls(load, { part: emptyConnector });
    await fireEvent.click(screen.getByRole("button", { name: "Used list issues in Linear." }));

    await waitFor(() => expect(summaryCalls()).toHaveLength(1));
    expect(summaryCalls()[0]).toContain("0 items");
  });

  it("opens a live call straight onto its output without fetching", async () => {
    const load = vi.fn<StoredItemOutputLoader>(pending);

    renderCalls(load, { detail: "inline" });
    await fireEvent.click(linearRow());

    await waitFor(() => expect(detailText()).toContain('"tool_slug": "LINEAR_LIST_ISSUES"'));
    expect(summaryCalls()).toHaveLength(0);
    expect(load).not.toHaveBeenCalled();
  });

  it("offers a retry when the synced detail cannot load", async () => {
    const load = vi.fn<StoredItemOutputLoader>(pending);

    renderCalls(load, { detail: "error" });
    await fireEvent.click(linearRow());

    expect(await screen.findByText("Couldn't load the details.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
    expect(document.querySelector("[data-multi-execute-detail]")).toBeNull();
    expect(load).not.toHaveBeenCalled();
  });
});

describe("a new execute envelope", () => {
  it("labels each item by its own status and names MCP items by their connector", () => {
    renderCalls(pending, {
      detail: "inline",
      part: storyExecutePart({
        toolCallId: "execute-mixed",
        items: [STORY_ITEMS.listIssues, STORY_ITEMS.searchPages, STORY_ITEMS.sendEmail],
      }),
    });

    expect(linearRow().textContent).toContain("Used list issues in Linear.");
    expect(screen.getByRole("button", { name: "Used search pages in Notion." })).toBeTruthy();
    expect(gmailRow().textContent).toContain("Couldn't use send an email in Gmail.");
    expect(document.body.textContent).not.toContain("the connected apps");
  });

  it("gives each waiting approval its own card with its own buttons", () => {
    renderCalls(pending, {
      detail: "inline",
      approvals: [
        { id: STORY_APPROVALS.promote, status: "Pending" },
        { id: STORY_APPROVALS.rollback, status: "Pending" },
      ],
      part: storyExecutePart({
        toolCallId: "execute-two-approvals",
        preliminary: true,
        items: [STORY_ITEMS.promoteWaiting, STORY_ITEMS.rollbackWaiting],
      }),
    });

    expect(document.querySelectorAll("[data-execute-item-request]")).toHaveLength(2);
    expect(screen.getAllByRole("button", { name: "Approve" })).toHaveLength(2);
    expect(screen.getAllByRole("button", { name: "Deny" })).toHaveLength(2);
    expect(screen.getByText("Waiting for approval to run Promote to production")).toBeTruthy();
    expect(screen.getByText("Waiting for approval to run Roll back staging")).toBeTruthy();
  });

  it("settles a denied item while an approved one runs on", () => {
    renderCalls(pending, {
      detail: "inline",
      part: storyExecutePart({
        toolCallId: "execute-decided",
        preliminary: true,
        items: [STORY_ITEMS.promoteRunning, STORY_ITEMS.rollbackDenied],
      }),
    });

    expect(screen.getByText("Using Promote to production in Acme Deploys…")).toBeTruthy();
    expect(screen.getByText("Roll back staging was denied.")).toBeTruthy();
    expect(document.querySelector("[data-execute-item-request]")).toBeNull();
  });

  it("offers the connect card for an item that needs a connection", () => {
    renderCalls(pending, {
      detail: "inline",
      part: storyExecutePart({
        toolCallId: "execute-connection",
        items: [STORY_ITEMS.createPageNeedsConnection],
      }),
    });

    const connect = screen.getByRole("link", { name: "Connect" });

    expect(connect.getAttribute("href")).toContain("connectorId=connector-notion");
    expect(connect.getAttribute("href")).not.toContain("toolCallId");
  });

  it("shows a live call's full output from the part without fetching", async () => {
    const load = vi.fn<StoredItemOutputLoader>(pending);

    renderCalls(load, { detail: "inline", part: STORY_TRUNCATED_PART, opened: ["item-0"] });
    await fireEvent.click(await showFullOutput());

    await waitFor(() => expect(detailText()).toContain("REI-412"));
    expect(load).not.toHaveBeenCalled();
  });

  it("tells a Claude Code row its output was cut without offering the full one", async () => {
    const load = vi.fn<StoredItemOutputLoader>(pending);

    renderCalls(load, { detail: "inline", part: STORY_HARNESS_CUT_PART, opened: ["item-0"] });

    await waitFor(() =>
      expect(detailText()).toContain("The output was too long to show here, so this is a summary."),
    );
    expect(detailText()).toContain("Page 1: Launch checklist <v1> & sign-off notes");
    expect(detailText()).not.toContain("untrusted_content");
    expect(screen.queryByRole("button", { name: "Show the full output" })).toBeNull();
    expect(load).not.toHaveBeenCalled();
  });

  it("reads a stored call's full output through the part's own transcript item", async () => {
    const load = vi.fn<StoredItemOutputLoader>(() => Promise.resolve(STORY_TRUNCATED_PART.output));

    renderCalls(load, { part: STORY_TRUNCATED_PART, opened: ["item-0"] });
    await fireEvent.click(await showFullOutput());

    await waitFor(() => expect(detailText()).toContain("REI-412"));
    expect(load).toHaveBeenCalledTimes(1);
    expect(load).toHaveBeenCalledWith(
      {
        conversationId: expect.any(String),
        itemId: transcriptItemId(STORY_MESSAGE_ID, STORY_PART_INDEX),
      },
      expect.anything(),
    );
    expect(load).not.toHaveBeenCalledWith(
      expect.objectContaining({ itemId: STORY_FULL_OUTPUT_ID }),
      expect.anything(),
    );
  });
});
