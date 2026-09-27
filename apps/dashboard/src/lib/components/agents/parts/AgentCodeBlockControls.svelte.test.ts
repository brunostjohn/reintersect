import type { ComponentProps } from "svelte";
import { CODE_BLOCK_COLLAPSE_LINES } from "@reintersect/tiptap/isomorphic/codeBlock";
import { createRawSnippet, flushSync, mount, unmount } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import InteractiveCodeBlockHarness from "./AgentCodeBlockControlsHarness.test.svelte";

const mounted: Array<ReturnType<typeof mount>> = [];
const writeText = vi.fn(() => Promise.resolve());
const shortCode = "const first = 1;\nconst second = 2;";

const button = (label: string) =>
  document.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);

const fileAction = createRawSnippet(() => ({
  render: () => "<button data-file-action></button>",
}));

const mountCode = (props: Partial<ComponentProps<typeof InteractiveCodeBlockHarness>> = {}) => {
  const component = mount(InteractiveCodeBlockHarness, {
    target: document.body,
    props: { initialContent: shortCode, ...props },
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

  it("labels a file preview with its name and size in place of the language", () => {
    mountCode({ file: { name: "attachment.ts", size: "932 B" }, actions: fileAction });

    const overlay = document.querySelector("[data-rei-copy-ignore]");
    const buttons = Array.from(overlay?.querySelectorAll("button") ?? []);

    expect(overlay?.textContent).toContain("attachment.ts");
    expect(overlay?.textContent).toContain("· 932 B");
    expect(overlay?.textContent).not.toContain("TypeScript");
    expect(document.querySelector('[title="attachment.ts"]')?.classList.contains("truncate")).toBe(
      true,
    );
    expect(buttons.at(-2)?.getAttribute("aria-label")).toBe("Copy code");
    expect(buttons.at(-1)?.hasAttribute("data-file-action")).toBe(true);
    expect(overlay?.classList.contains("md:opacity-0")).toBe(false);
    expect(buttons.at(-1)?.parentElement?.classList.contains("md:opacity-0")).toBe(true);
    expect(document.querySelector(".group\\/node-codeblock")?.classList.contains("my-4")).toBe(
      false,
    );
  });

  it("keeps the language label and block margin without a file", () => {
    mountCode();

    const overlay = document.querySelector("[data-rei-copy-ignore]");

    expect(overlay?.textContent).toContain("TypeScript");
    expect(overlay?.classList.contains("md:opacity-0")).toBe(true);
    expect(document.querySelector("[data-file-action]")).toBeNull();
    expect(document.querySelector(".group\\/node-codeblock")?.classList.contains("my-4")).toBe(
      true,
    );
  });
});
