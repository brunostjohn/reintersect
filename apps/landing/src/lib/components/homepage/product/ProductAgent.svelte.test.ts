import { cleanup, render } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  conversationPane,
  createState,
  emptyAgentReveals,
} from "$lib/components/homepage/chapter-state";
import ProductAgent from "./ProductAgent.svelte";

vi.mock("@reintersect/ui", async () => {
  const { default: Avatar } = await import("./test-avatar.svelte");

  return { BlobatarAvatar: Avatar };
});

vi.mock("@reintersect/ui/utils", () => ({
  cn: (...classes: Array<string | false | undefined>) =>
    classes.filter((className): className is string => Boolean(className)).join(" "),
}));

class TestResizeObserver {
  observe() {}
  disconnect() {}
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const renderAgent = (
  agentReveals: Record<keyof ReturnType<typeof emptyAgentReveals>, number>,
  overrides: Partial<Parameters<typeof createState>[1]> = {},
) => {
  vi.stubGlobal("ResizeObserver", TestResizeObserver);

  return render(ProductAgent, {
    props: {
      state: createState(0, {
        view: "agent",
        agentPhase: "complete",
        agentReveals,
        pane: conversationPane("agent-work", 20, 1),
        layers: { compose: 0, source: 0, conversation: 0, agent: 1, github: 0 },
        ...overrides,
      }),
      onAction: vi.fn(),
      active: false,
    },
  });
};

describe("agent transcript activity connectors", () => {
  it("leaves the last visible activity row without a connector", () => {
    const reveals = {
      ...emptyAgentReveals(),
      assistant: 1,
      openingChain: 1,
      read: 1,
      repository: 1,
      file: 1,
      leo: 1,
      sam: 1,
      reaction: 1,
      response: 1,
      responseChain: 1,
      edit: 1,
      testFile: 1,
      command: 1,
      terminal: 1,
      result: 1,
      download: 1,
      pullRequest: 1,
    };
    const view = renderAgent(reveals);
    const openingRows = [
      ...view.container.querySelectorAll(
        '[data-demo="agent-activity"] > .demo-agent-insert > .demo-coding-step',
      ),
    ];
    const editingRows = [
      ...view.container.querySelectorAll(
        '[data-demo="agent-activity-edit"] > .demo-agent-insert > .demo-coding-step',
      ),
    ];

    expect(openingRows.map((row) => row.classList.contains("has-next"))).toEqual([
      true,
      true,
      false,
    ]);
    expect(editingRows.map((row) => row.classList.contains("has-next"))).toEqual([
      true,
      true,
      false,
    ]);
    expect(
      openingRows.map((row) => row.getAttribute("style")?.includes("padding-bottom: 12px")),
    ).toEqual([true, true, false]);
    expect(
      view.container.querySelector('[data-demo="agent-command"]')?.classList.contains("has-next"),
    ).toBe(false);
  });

  it("updates the connector at each reveal boundary", async () => {
    const reveals = { ...emptyAgentReveals(), assistant: 1, read: 1 };
    const view = renderAgent(reveals);
    const read = () =>
      view.container.querySelector(
        '[data-demo="agent-activity"] > .demo-agent-insert > .demo-coding-step',
      );
    expect(read()?.classList.contains("has-next")).toBe(false);

    await view.rerender({
      state: createState(0, {
        view: "agent",
        agentPhase: "complete",
        agentReveals: { ...reveals, repository: 1 },
        pane: conversationPane("agent-work", 20, 1),
        layers: { compose: 0, source: 0, conversation: 0, agent: 1, github: 0 },
      }),
      onAction: vi.fn(),
      active: false,
    });
    expect(read()?.classList.contains("has-next")).toBe(true);
  });
});

describe("agent transcript entrances", () => {
  it("fades and rises the opening block while it arrives", () => {
    const view = renderAgent({ ...emptyAgentReveals(), assistant: 0.5 });
    const opening = view.container.querySelector('[data-demo="agent-opening"]');
    const style = opening?.getAttribute("style") ?? "";

    expect(style).toContain("opacity: 0.5");
    expect(style).toContain("translateY");
  });

  it("streams the opening message one word at a time", () => {
    const view = renderAgent({ ...emptyAgentReveals(), assistant: 1 });
    const opening = view.container.querySelector('[data-demo="agent-opening"]');
    const tokens = [...(opening?.querySelectorAll(".demo-streaming-token") ?? [])];
    const words = tokens.filter((token) => token.classList.contains("demo-streaming-word"));

    expect(tokens).toHaveLength(47);
    expect(words).toHaveLength(24);
    expect(words[0].getAttribute("style")).toContain("opacity: 0");
  });

  it("keeps each activity chain out of the layout until its message has streamed", () => {
    const streaming = renderAgent({ ...emptyAgentReveals(), assistant: 1, response: 1 });

    expect(
      streaming.container.querySelector('[data-demo="agent-activity"]')?.getAttribute("style"),
    ).toContain("display: none");
    expect(
      streaming.container.querySelector('[data-demo="agent-activity-edit"]')?.getAttribute("style"),
    ).toContain("display: none");
    cleanup();

    const streamed = renderAgent({
      ...emptyAgentReveals(),
      assistant: 1,
      openingChain: 1,
      response: 1,
      responseChain: 1,
    });

    expect(
      streamed.container.querySelector('[data-demo="agent-activity"]')?.getAttribute("style"),
    ).not.toContain("display: none");
    expect(
      streamed.container.querySelector('[data-demo="agent-activity-edit"]')?.getAttribute("style"),
    ).not.toContain("display: none");
  });
});

describe("agent activity rows", () => {
  it("keeps diff counts outside the shimmering label", () => {
    const view = renderAgent(
      { ...emptyAgentReveals(), assistant: 1, response: 1, edit: 1 },
      { agentPhase: "working" },
    );
    const row = view.container.querySelector('[data-demo="agent-edit"]');
    const label = row?.querySelector(".demo-coding-label");

    expect(label?.classList.contains("shimmer")).toBe(true);
    expect(label?.querySelector(".demo-code-add")).toBeNull();
    expect(row?.querySelector(".demo-coding-line > .demo-code-add")?.textContent).toBe("+9");
    expect(row?.querySelector(".demo-coding-line > .demo-code-remove")?.textContent).toBe("−41");
  });
});

describe("agent result attachments", () => {
  it("holds the CSV card back until its own reveal", () => {
    const hidden = renderAgent({ ...emptyAgentReveals(), assistant: 1, response: 1, result: 1 });
    expect(
      hidden.container.querySelector('[data-demo="agent-download"]')?.getAttribute("style"),
    ).toContain("display: none");
    cleanup();

    const view = renderAgent({
      ...emptyAgentReveals(),
      assistant: 1,
      response: 1,
      result: 1,
      download: 1,
    });
    const card = view.container.querySelector('[data-demo="agent-download"]');

    expect(card?.getAttribute("style")).not.toContain("display: none");
    expect(card?.querySelector(".demo-file-download-meta")?.textContent).toBe(
      "checklist-completion.csv · 4 KB",
    );
  });

  it("closes the terminal with a download control and a status line", () => {
    const view = renderAgent({
      ...emptyAgentReveals(),
      assistant: 1,
      response: 1,
      command: 1,
      terminal: 1,
    });
    const footer = view.container.querySelector(".demo-coding-terminal-footer");

    expect(footer?.querySelector(".demo-coding-terminal-download")?.textContent?.trim()).toBe(
      "Download",
    );
    expect(footer?.querySelector(".demo-coding-terminal-status")?.textContent?.trim()).toBe(
      "Succeeded",
    );
    expect(footer?.textContent).not.toContain("checklist-completion.csv");
  });
});
