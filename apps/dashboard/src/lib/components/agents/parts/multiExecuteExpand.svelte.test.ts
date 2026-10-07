import type { StoredItemOutputLoader } from "./itemDetail";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import MultiExecuteStoryHost from "./MultiExecuteStoryHost.svelte";
import { STORED_OUTPUT_PARTS } from "./storedOutputFixtures";

class ResizeObserverMock {
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();
}

interface RenderOptions {
  readonly part?: { readonly toolCallId: string };
  readonly detail?: "stored" | "inline" | "error";
}

const { nativeConnector, emptyConnector } = STORED_OUTPUT_PARTS;

const pending = () => new Promise<unknown>(() => undefined);

const resolved = () => Promise.resolve<unknown>(nativeConnector.output);

const appsRow = () => screen.getByRole("button", { name: /Linear and Gmail/ });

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

const renderCalls = (load: StoredItemOutputLoader, { part, detail }: RenderOptions = {}) =>
  render(MultiExecuteStoryHost, { props: { part: part ?? nativeConnector, load, detail } });

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", ResizeObserverMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("a native connector call", () => {
  it("keeps the collapsed rows the preview tier draws and fetches nothing", () => {
    const load = vi.fn<StoredItemOutputLoader>(pending);

    renderCalls(load);

    expect(searchRow().textContent).toContain("effect schema decode unknown");
    expect(appsRow().textContent).toContain("across 2 actions");
    expect(sourceLinks()).toHaveLength(1);
    expect(document.querySelector("[data-multi-execute-detail]")).toBeNull();
    expect(load).not.toHaveBeenCalled();
  });

  it("opens a row on its own calls' summary and fetches the full output once", async () => {
    const load = vi.fn<StoredItemOutputLoader>(pending);

    renderCalls(load);
    await fireEvent.click(appsRow());

    await waitFor(() => expect(summaryCalls()).toHaveLength(2));
    expect(summaryCalls()[0]).toContain("Linear");
    expect(summaryCalls()[0]).toContain("3 items");
    expect(summaryCalls()[1]).toContain("Gmail");
    expect(summaryCalls()[1]).toContain("401 Unauthorized: reconnect Gmail to send email.");
    expect(summaryCalls().join(" ")).not.toMatch(/LINEAR_LIST_ISSUES|GMAIL_SEND_EMAIL/u);
    expect(detailText()).not.toContain("Web search");
    expect(await screen.findByText("Loading the full output…")).toBeTruthy();
    expect(appsRow().getAttribute("aria-busy")).toBe("true");
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("swaps the summary for that row's results once the full output arrives", async () => {
    const load = vi.fn<StoredItemOutputLoader>(resolved);

    renderCalls(load);
    await fireEvent.click(appsRow());

    await waitFor(() => expect(detailText()).toContain('"tool_slug": "LINEAR_LIST_ISSUES"'));
    expect(detailText()).toContain('"tool_slug": "GMAIL_SEND_EMAIL"');
    expect(detailText()).not.toContain('"tool_slug": "COMPOSIO_SEARCH_WEB"');
    expect(summaryCalls()).toHaveLength(0);
    expect(appsRow().hasAttribute("aria-busy")).toBe(false);
  });

  it("keeps the summary when the full output fails and loads it on retry", async () => {
    const load = vi
      .fn<StoredItemOutputLoader>()
      .mockRejectedValueOnce(new Error("Output not found"))
      .mockResolvedValueOnce(nativeConnector.output);

    renderCalls(load);
    await fireEvent.click(appsRow());

    expect(await screen.findByText("Couldn't load the full output.")).toBeTruthy();
    expect(summaryCalls()).toHaveLength(2);
    expect(screen.queryByText("Couldn't load the details.")).toBeNull();

    const retry = screen.getByRole("button", { name: "Try again" });

    retry.focus();
    await fireEvent.click(retry);

    expect(document.activeElement).toBe(appsRow());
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
    await fireEvent.click(appsRow());
    await waitFor(() => expect(detailText()).toContain('"tool_slug": "LINEAR_LIST_ISSUES"'));

    await fireEvent.click(searchRow());

    await waitFor(() => expect(detailText()).toContain('"tool_slug": "COMPOSIO_SEARCH_WEB"'));
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("opens a call that came back empty on its summary", async () => {
    const load = vi.fn<StoredItemOutputLoader>(pending);

    renderCalls(load, { part: emptyConnector });
    await fireEvent.click(screen.getByRole("button", { name: "Used Linear." }));

    await waitFor(() => expect(summaryCalls()).toHaveLength(1));
    expect(summaryCalls()[0]).toContain("0 items");
  });

  it("opens a live call straight onto its output without fetching", async () => {
    const load = vi.fn<StoredItemOutputLoader>(pending);

    renderCalls(load, { detail: "inline" });
    await fireEvent.click(appsRow());

    await waitFor(() => expect(detailText()).toContain('"tool_slug": "LINEAR_LIST_ISSUES"'));
    expect(summaryCalls()).toHaveLength(0);
    expect(load).not.toHaveBeenCalled();
  });

  it("offers a retry when the synced detail cannot load", async () => {
    const load = vi.fn<StoredItemOutputLoader>(pending);

    renderCalls(load, { detail: "error" });
    await fireEvent.click(appsRow());

    expect(await screen.findByText("Couldn't load the details.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
    expect(document.querySelector("[data-multi-execute-detail]")).toBeNull();
    expect(load).not.toHaveBeenCalled();
  });
});
