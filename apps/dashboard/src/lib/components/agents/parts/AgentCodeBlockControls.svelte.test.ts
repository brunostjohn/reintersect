import { CODE_BLOCK_COLLAPSE_LINES } from "@reintersect/tiptap/isomorphic/codeBlock";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import InteractiveCodeBlockHarness from "./AgentCodeBlockControlsHarness.test.svelte";

const mounted: Array<ReturnType<typeof mount>> = [];
const writeText = vi.fn(() => Promise.resolve());
const shortCode = "const first = 1;\nconst second = 2;";

const button = (label: string) =>
  document.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);

const mountCode = () => {
  const component = mount(InteractiveCodeBlockHarness, {
    target: document.body,
    props: { initialContent: shortCode },
  });
  mounted.push(component);
  flushSync();
  return component;
};

beforeEach(() => {
  vi.stubGlobal("matchMedia", (media: string) => ({
    matches: false,
    media,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  vi.stubGlobal("isSecureContext", true);
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText },
  });
});

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
  localStorage.clear();
  writeText.mockClear();
  vi.unstubAllGlobals();
});

describe("InteractiveCodeBlock controls", () => {
  it("omits the unusable collapse tooltip while preserving full code and live controls", async () => {
    mountCode();

    expect(document.querySelectorAll("[data-tooltip-trigger]")).toHaveLength(2);
    expect(button("Collapse code block")).toBeNull();
    expect(document.querySelector("pre code")?.textContent).toBe(shortCode);
    expect(document.querySelector("[data-rei-copy-ignore] > div")?.classList.contains("w-0")).toBe(
      true,
    );

    const wrap = button("Wrap code lines");
    wrap?.focus();
    expect(document.activeElement).toBe(wrap);
    wrap?.click();
    flushSync();
    expect(button("Unwrap code lines")?.getAttribute("aria-pressed")).toBe("true");

    const copy = button("Copy code");
    copy?.focus();
    expect(document.activeElement).toBe(copy);
    copy?.click();
    await Promise.resolve();
    expect(writeText).toHaveBeenCalledWith(shortCode);
    expect(document.querySelector("pre code")?.textContent).toBe(shortCode);
  });

  it("restores normal collapse controls when streaming grows past the threshold", () => {
    const component = mountCode();
    const longCode = Array.from(
      { length: CODE_BLOCK_COLLAPSE_LINES + 1 },
      (_, index) => `const line${index} = ${index};`,
    ).join("\n");

    component.setContent(longCode);
    flushSync();

    expect(document.querySelectorAll("[data-tooltip-trigger]")).toHaveLength(3);
    expect(document.querySelector(".code-block-collapsed")).not.toBeNull();
    expect(document.querySelector("pre code")?.textContent).toBe(longCode);

    button(`Expand code block (${CODE_BLOCK_COLLAPSE_LINES + 1} lines)`)?.click();
    flushSync();
    expect(document.querySelector(".code-block-collapsed")).toBeNull();
    expect(button("Collapse code block")?.getAttribute("tabindex")).toBe("0");

    button("Collapse code block")?.click();
    flushSync();
    expect(document.querySelector(".code-block-collapsed")).not.toBeNull();
    expect(document.querySelector("pre code")?.textContent).toBe(longCode);

    component.setContent(shortCode);
    flushSync();
    expect(document.querySelectorAll("[data-tooltip-trigger]")).toHaveLength(2);
    expect(button("Collapse code block")).toBeNull();
    expect(document.querySelector("pre code")?.textContent).toBe(shortCode);
  });
});
