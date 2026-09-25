import { cleanup, render, screen } from "@testing-library/svelte";
import { beforeEach, describe, expect, it } from "vitest";
import Harness from "$lib/components/agents/mdx/AgentMdxHarness.test.svelte";
import { DASHBOARD_URL } from "$lib/constants";
import { makeStoryCustomEmojiAdapter } from "$lib/customEmoji";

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

describe("AgentMarkdown tables", () => {
  it("keeps generated table columns readable inside a horizontal scroller", async () => {
    render(Harness, {
      content:
        "| Owner | Status | Context | Next step |\n| --- | --- | --- | --- |\n| Product | In progress | A long explanation that should wrap without collapsing into a narrow column. | Review the implementation and confirm the result. |",
    });

    const table = await screen.findByRole("table");
    const scroller = table.closest("[data-streamdown-table]");
    const cells = await screen.findAllByRole("cell");

    expect(scroller?.classList).toContain("max-w-full");
    expect(scroller?.classList).toContain("overflow-x-auto");
    expect(table.classList).toContain("min-w-full");
    expect(table.classList).toContain("w-max");
    expect(cells).not.toHaveLength(0);

    for (const cell of cells) {
      expect(cell.classList).toContain("min-w-[12rem]");
      expect(cell.classList).toContain("max-w-[32rem]");
      expect(cell.classList).not.toContain("min-w-0");
    }
  });
});

describe("AgentMarkdown incomplete-markdown repair", () => {
  it("does not append a math dollar for runes inside inline code in a table", async () => {
    render(Harness, {
      content:
        "| Svelte 4 | Svelte 5 |\n| --- | --- |\n| let count = 0 | `let count = $state(0)` |",
    });

    const cells = await screen.findAllByRole("cell");
    const runeCell = cells.find((cell) => cell.textContent?.includes("state(0)"));

    expect(runeCell?.textContent?.trim()).toBe("let count = $state(0)");
  });

  it("does not append repair characters for code spans in a paragraph", async () => {
    render(Harness, {
      content: "Use `$props()` to declare props computed via `count * 2`",
    });

    await screen.findByText("to declare props computed via", { exact: false });

    expect(document.body.textContent).toContain("to declare props computed via count * 2");
    expect(document.body.textContent).not.toMatch(/[$*]\s*$/);
  });

  it("still closes a genuinely unclosed inline math span", async () => {
    render(Harness, { content: "The sum $x + y" });

    const math = await screen.findByText(
      (_, element) => element?.classList.contains("katex") === true,
      { exact: false },
    );

    expect(math).not.toBeNull();
  });
});

describe("AgentMarkdown custom emoji", () => {
  it("renders a known shortcode as the emoji image", async () => {
    render(Harness, {
      content: "Shipped it :shipit: today",
      customEmoji: makeStoryCustomEmojiAdapter(),
    });

    const image = await screen.findByAltText(":shipit:");

    expect(image.tagName).toBe("IMG");
    expect(document.body.textContent).not.toContain(":shipit:");
  });

  it("keeps an unknown shortcode as text", async () => {
    render(Harness, {
      content: "Nothing called :not_real: here",
      customEmoji: makeStoryCustomEmojiAdapter(),
    });

    await screen.findByText("here", { exact: false });

    expect(document.body.textContent).toContain(":not_real:");
    expect(screen.queryByAltText(":not_real:")).toBeNull();
  });

  it("keeps a shortcode literal inside inline code", async () => {
    render(Harness, {
      content: "Type `:shipit:` to use it",
      customEmoji: makeStoryCustomEmojiAdapter(),
    });

    await screen.findByText("to use it", { exact: false });

    expect(document.querySelector("code")?.textContent).toBe(":shipit:");
    expect(screen.queryByAltText(":shipit:")).toBeNull();
  });
});
