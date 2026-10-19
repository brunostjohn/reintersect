import { cleanup, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import Playground from "./AgentConversationMentionPlayground.svelte";

vi.mock("$app/navigation", () => ({ goto: vi.fn() }));

afterEach(cleanup);

describe("agent Markdown conversation resolution", () => {
  it("resolves an agent chat through its existing mention and navigation", async () => {
    render(Playground, { state: "agent" });

    const label = await screen.findByText("Feature map");
    const chip = label.closest("a");

    expect(chip?.getAttribute("href")).toBe("/agents/agent-story");
    expect(chip?.getAttribute("data-mention-type")).toBe("agentConversation");
    expect(chip?.getAttribute("data-mention-id")).toBe("agent-story");
    expect(chip?.querySelector("[data-mention-unavailable]")).toBeNull();
  });

  it("uses a localized label for an untitled agent chat instead of its ID", async () => {
    render(Playground, { state: "untitled" });

    const label = await screen.findByText("Agent conversation");

    expect(label.closest("a")?.getAttribute("href")).toBe("/agents/agent-story");
    expect(screen.queryByText("agent-story")).toBeNull();
  });

  it("retains circle conversation resolution and its canonical copy attributes", async () => {
    render(Playground, { state: "post" });

    const label = await screen.findByText("Release plan");
    const chip = label.closest("a");

    expect(chip?.getAttribute("href")).toBe("/circles/product/conversation/post-story");
    expect(chip?.getAttribute("data-mention-type")).toBe("post");
    expect(chip?.getAttribute("data-mention-id")).toBe("post-story");
  });

  it("does not show an unavailable chip while resolution is loading", () => {
    render(Playground, { state: "loading" });

    expect(document.querySelector("[data-type=mention]")).toBeNull();
    expect(document.querySelector('[aria-hidden="true"]')).not.toBeNull();
  });

  it("shows an unavailable chip without a title or link when neither query returns a row", async () => {
    render(Playground, { state: "empty" });

    await vi.waitFor(() =>
      expect(document.querySelector("[data-mention-unavailable]")).not.toBeNull(),
    );
    expect(document.querySelector("[data-type=mention]")?.getAttribute("href")).toBeNull();
    expect(screen.queryByText("Feature map")).toBeNull();
    expect(screen.queryByText("Release plan")).toBeNull();
  });

  it("preserves a post lookup error when the agent query completes empty", async () => {
    render(Playground, { state: "post-error" });

    await vi.waitFor(() => expect(document.querySelector("[data-mention-error]")).not.toBeNull());
    expect(document.querySelector("[data-mention-unavailable]")).toBeNull();
    expect(document.querySelector("[data-type=mention]")?.getAttribute("data-mention-type")).toBe(
      "post",
    );
    expect(document.querySelector("[data-type=mention]")?.getAttribute("href")).toBeNull();
  });

  it("preserves an agent lookup error when the separate post reference query completes empty", async () => {
    render(Playground, { state: "resolver-errors" });

    await vi.waitFor(() => expect(document.querySelector("[data-mention-error]")).not.toBeNull());
    expect(document.querySelector("[data-mention-unavailable]")).toBeNull();
    expect(document.querySelector("[data-type=mention]")?.getAttribute("href")).toBeNull();
  });

  it("shows a query error rather than claiming the reference is unavailable", async () => {
    render(Playground, { state: "error" });

    await vi.waitFor(() => expect(document.querySelector("[data-mention-error]")).not.toBeNull());
    expect(document.querySelector("[data-mention-unavailable]")).toBeNull();
    expect(document.querySelector("[data-type=mention]")?.getAttribute("data-mention-type")).toBe(
      "agentConversation",
    );
  });
});
