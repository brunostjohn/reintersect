import { cleanup, render, screen } from "@testing-library/svelte";
import { beforeEach, describe, expect, it } from "vitest";
import Harness from "$lib/components/agents/mdx/AgentMdxHarness.test.svelte";
import { DASHBOARD_URL } from "$lib/constants";

beforeEach(() => {
  cleanup();
});

describe("AgentMarkdown links", () => {
  it("allows links on the configured dashboard origin", async () => {
    const href = `${DASHBOARD_URL}/circles/general`;

    render(Harness, { content: `[Open General](${href})` });

    const link = await screen.findByRole("link", { name: "Open General" });

    expect(link.getAttribute("href")).toBe(href);
    expect(document.querySelector("[data-streamdown-link-blocked]")).toBeNull();
  });

  it("blocks an http link on an unrelated origin", () => {
    const dashboard = new URL(DASHBOARD_URL);
    const port = dashboard.port === "" ? "" : `:${dashboard.port}`;
    const lookalike = new URL(
      "/circles/general",
      `${dashboard.protocol}//${dashboard.hostname}.evil${port}`,
    );

    render(Harness, {
      content: `[Do not open](${lookalike.href})`,
    });

    expect(screen.queryByRole("link", { name: "Do not open" })).toBeNull();
    expect(document.querySelector("[data-streamdown-link-blocked]")?.textContent).toContain(
      "[blocked]",
    );
  });
});
