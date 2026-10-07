import type { StoredItemOutputLoader } from "$lib/components/agents/parts/itemDetail";
import { QueryClient } from "@tanstack/svelte-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { STORED_OUTPUT_PARTS } from "$lib/components/agents/parts/storedOutputFixtures";
import StoredOutputStoryHost from "./StoredOutputStoryHost.svelte";

vi.mock("$lib/components/agents/parts/TerminalOutput.svelte", async () => ({
  default: (await import("./TerminalOutputDouble.test.svelte")).default,
}));

class ResizeObserverMock {
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();
}

const FULL_JSON_MARK = '"total_count": 3';

const { harnessConnector, harnessCommand } = STORED_OUTPUT_PARTS;

const pending = () => new Promise<unknown>(() => undefined);

const connectorRow = () => screen.getByRole("button", { name: /ExecuteConnectorTools/ });

const commandRow = () => screen.getByRole("button", { name: /pnpm vitest run --reporter verbose/ });

const summaryCalls = () => document.querySelectorAll("[data-stored-output-call]");

const terminalText = () => document.querySelector("[data-terminal-output]")?.textContent ?? "";

const renderPart = (part: { readonly toolCallId: string }, load: StoredItemOutputLoader) =>
  render(StoredOutputStoryHost, { props: { part, load, queryClient: new QueryClient() } });

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", ResizeObserverMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("a connector call whose output is stored outside Zero", () => {
  it("shows the summary when the row opens and fetches the full output only then", async () => {
    const load = vi.fn<StoredItemOutputLoader>(pending);

    renderPart(harnessConnector, load);

    expect(load).not.toHaveBeenCalled();
    expect(summaryCalls()).toHaveLength(0);

    await fireEvent.click(connectorRow());

    await waitFor(() => expect(summaryCalls()).toHaveLength(3));
    expect(load).toHaveBeenCalledTimes(1);
    expect(Array.from(summaryCalls(), (call) => call.textContent?.trim())).toStrictEqual([
      expect.stringContaining("Web search"),
      expect.stringContaining("Linear"),
      expect.stringContaining("Gmail"),
    ]);
    expect(Array.from(summaryCalls(), (call) => call.textContent).join(" ")).not.toMatch(
      /COMPOSIO_SEARCH_WEB|LINEAR_LIST_ISSUES|GMAIL_SEND_EMAIL/u,
    );
    expect(document.body.textContent).toContain("3 items");
    expect(document.body.textContent).toContain("401 Unauthorized: reconnect Gmail to send email.");
    expect(await screen.findByText("Loading the full output…")).toBeTruthy();
    expect(connectorRow().getAttribute("aria-busy")).toBe("true");
  });

  it("replaces the summary with the full output once it arrives", async () => {
    const load = vi.fn<StoredItemOutputLoader>(() => Promise.resolve(harnessConnector.output));

    renderPart(harnessConnector, load);
    await fireEvent.click(connectorRow());

    await waitFor(() => expect(document.body.textContent).toContain(FULL_JSON_MARK));
    expect(summaryCalls()).toHaveLength(0);
    expect(connectorRow().hasAttribute("aria-busy")).toBe(false);
  });

  it("keeps the summary when the full output fails and loads it on retry", async () => {
    const load = vi
      .fn<StoredItemOutputLoader>()
      .mockRejectedValueOnce(new Error("Output not found"))
      .mockResolvedValueOnce(harnessConnector.output);

    renderPart(harnessConnector, load);
    await fireEvent.click(connectorRow());

    expect(await screen.findByText("Couldn't load the full output.")).toBeTruthy();
    expect(summaryCalls()).toHaveLength(3);
    expect(screen.queryByText("Couldn't load the details.")).toBeNull();

    await fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    await waitFor(() => expect(document.body.textContent).toContain(FULL_JSON_MARK));
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("reuses the full output when the row opens again", async () => {
    const load = vi.fn<StoredItemOutputLoader>(() => Promise.resolve(harnessConnector.output));

    renderPart(harnessConnector, load);
    await fireEvent.click(connectorRow());
    await waitFor(() => expect(document.body.textContent).toContain(FULL_JSON_MARK));

    await fireEvent.click(connectorRow());
    await fireEvent.click(connectorRow());

    await waitFor(() => expect(document.body.textContent).toContain(FULL_JSON_MARK));
    expect(load).toHaveBeenCalledTimes(1);
  });
});

describe("a command whose output is stored outside Zero", () => {
  it("opens on the start of the output, then fills the terminal with the rest", async () => {
    const resolvers: Array<(output: unknown) => void> = [];
    const load = vi.fn<StoredItemOutputLoader>(
      () =>
        new Promise((resolve) => {
          resolvers.push(resolve);
        }),
    );

    renderPart(harnessCommand, load);
    await fireEvent.click(commandRow());

    await waitFor(() => expect(terminalText()).toMatch(/^✓ src\/lib\/retry\.test\.ts/u));
    expect(terminalText().endsWith("…")).toBe(true);
    expect(terminalText().length).toBeLessThan(harnessCommand.output.stdout.length);
    expect(load).toHaveBeenCalledTimes(1);

    resolvers[0]?.(harnessCommand.output);

    await waitFor(() => expect(terminalText()).toBe(harnessCommand.output.stdout));
  });
});
