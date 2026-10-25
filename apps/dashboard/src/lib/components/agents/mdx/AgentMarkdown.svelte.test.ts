import { cleanup, render, screen } from "@testing-library/svelte";
import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Harness from "$lib/components/agents/mdx/AgentMdxHarness.test.svelte";
import { DASHBOARD_URL } from "$lib/constants";
import { makeStoryCustomEmojiAdapter } from "$lib/customEmoji";

const reducedMotion = vi.hoisted(() => ({ current: false }));

vi.mock("svelte/motion", async (importOriginal) => ({
  ...(await importOriginal<typeof import("svelte/motion")>()),
  prefersReducedMotion: reducedMotion,
}));

beforeEach(() => {
  cleanup();
  reducedMotion.current = false;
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
    expect(table.classList).toContain("w-full");
    expect(table.classList).toContain("sm:w-max");
    expect(table.classList).toContain("[&:has(th:nth-child(4))]:w-max");
    expect(cells).not.toHaveLength(0);

    for (const cell of cells) {
      expect(cell.classList).toContain("min-w-[6rem]");
      expect(cell.classList).toContain("max-w-[16rem]");
      expect(cell.classList).toContain("sm:min-w-[12rem]");
      expect(cell.classList).toContain("sm:max-w-[32rem]");
      expect(cell.classList).toContain("[overflow-wrap:anywhere]");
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

  it("leaves a lone Svelte rune in prose as text", async () => {
    render(Harness, { content: "The $effect's re-plan comparisons settle even if state lags" });

    await screen.findByText("re-plan comparisons settle", { exact: false });

    expect(document.querySelector(".katex")).toBeNull();
    expect(document.body.textContent).toContain("The $effect's re-plan comparisons settle");
  });
});

describe("AgentMarkdown lists", () => {
  it("wraps tight numbered item text in a paragraph so the number grid stays aligned", async () => {
    render(Harness, { content: "3. **Graph.** The answer, unchanged.\n4. Next step" });

    await screen.findByText("Next step");

    const items = [...document.querySelectorAll("ol > li")];
    const bareText = items.flatMap((item) =>
      [...item.childNodes].filter(
        (node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim(),
      ),
    );

    expect(items).toHaveLength(2);
    expect(items.map((item) => item.firstElementChild?.tagName)).toEqual(["P", "P"]);
    expect(bareText).toEqual([]);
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

describe("AgentMarkdown streaming animation", () => {
  const ANIMATION = { enabled: true, animateOnMount: true, type: "fade" } as const;
  const FADE_MS = 500;

  const animatedWords = (element: Element | undefined) =>
    element?.querySelectorAll('span[style*="sd-fade"]').length ?? 0;
  const paragraphs = () => [...document.querySelectorAll("p")];

  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("fades streaming words in with the library's 500ms ease-in", () => {
    render(Harness, {
      content: "The first block is complete.\n\nThe second block is streaming",
      animation: ANIMATION,
      streaming: true,
    });

    const word = paragraphs()[1]?.querySelector<HTMLElement>('span[style*="sd-fade"]');

    expect(word?.style.animationDuration).toBe("500ms");
    expect(word?.style.animationTimingFunction).toBe("ease-in");
  });

  it("renders streaming words without a fade when reduced motion is requested", () => {
    reducedMotion.current = true;

    render(Harness, {
      content: "The first block is complete.\n\nThe second block is streaming",
      animation: ANIMATION,
      streaming: true,
    });

    expect(animatedWords(document.body)).toBe(0);
    expect(paragraphs()[1]?.textContent).toBe("The second block is streaming");
  });

  it("animates only the block that is still streaming", () => {
    render(Harness, {
      content: "The first block is complete.\n\nThe second block is streaming",
      animation: ANIMATION,
      streaming: true,
    });

    const [first, second] = paragraphs();

    expect(animatedWords(first)).toBe(0);
    expect(animatedWords(second)).toBeGreaterThan(0);
  });

  it("renders a completed block as plain text once its fade has finished", async () => {
    const view = render(Harness, {
      content: "The first block is complete.\n\nThe second",
      animation: ANIMATION,
      streaming: true,
    });

    await view.rerender({
      content: "The first block is complete.\n\nThe second block landed.\n\nThe third",
      animation: ANIMATION,
      streaming: true,
    });

    expect(animatedWords(paragraphs()[1])).toBeGreaterThan(0);

    vi.advanceTimersByTime(FADE_MS);
    flushSync();

    const [, second, third] = paragraphs();

    expect(animatedWords(second)).toBe(0);
    expect(second?.textContent).toBe("The second block landed.");
    expect(animatedWords(third)).toBeGreaterThan(0);
  });

  it("stops animating when the message settles", async () => {
    const content = "The first block is complete.\n\nThe second block is complete.";
    const view = render(Harness, { content, animation: ANIMATION, streaming: true });

    await view.rerender({ content, animation: ANIMATION, streaming: false });
    vi.advanceTimersByTime(FADE_MS);
    flushSync();

    expect(animatedWords(document.body)).toBe(0);
    expect(paragraphs().map((paragraph) => paragraph.textContent)).toEqual([
      "The first block is complete.",
      "The second block is complete.",
    ]);
  });

  it("renders markdown loaded from history without animated words", () => {
    render(Harness, {
      content: "The first block is complete.\n\nThe second block is complete.",
      animation: { ...ANIMATION, enabled: false, animateOnMount: false },
      streaming: false,
    });

    expect(animatedWords(document.body)).toBe(0);
  });
});
