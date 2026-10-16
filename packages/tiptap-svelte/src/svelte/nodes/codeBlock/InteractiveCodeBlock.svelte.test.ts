// @vitest-environment jsdom

import { lowlight } from "@reintersect/tiptap/isomorphic/codeBlock";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import InteractiveCodeBlock from "./InteractiveCodeBlock.svelte";

vi.mock("./CodeBlockShell.svelte", async () => ({
  default: (await import("./CodeBlockShellStub.test.svelte")).default,
}));

interface CodeProps {
  language: string | null;
  content: string;
  streaming: boolean;
  expanded?: boolean;
  onExpandedChange?: (expanded: boolean) => void;
}

const mounted: Array<ReturnType<typeof mount>> = [];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame"] });
});

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const renderCode = (initial: CodeProps) => {
  const target = document.createElement("div");
  const props = $state(initial);

  document.body.append(target);
  mounted.push(mount(InteractiveCodeBlock, { target, props }));
  flushSync();

  return {
    props,
    code: () => target.querySelector("code"),
    shell: () => target.querySelector<HTMLElement>('[data-testid="code-block-shell"]'),
  };
};

const nextFrame = () => {
  vi.advanceTimersToNextFrame();
  flushSync();
};

const markup = (element: Element | null) => element?.innerHTML.replace(/<!--[\s\S]*?-->/g, "");

const plainTextChildren = (element: Element | null) =>
  [...(element?.childNodes ?? [])]
    .filter((node) => node.nodeType === Node.TEXT_NODE)
    .map((node) => node.textContent);

describe("InteractiveCodeBlock while streaming", () => {
  it("renders an unknown-language fence as plain text without auto-detection", () => {
    const highlightAuto = vi.spyOn(lowlight, "highlightAuto");
    const highlight = vi.spyOn(lowlight, "highlight");
    const { props, code } = renderCode({
      language: null,
      content: "const a = 1;\n",
      streaming: true,
    });

    props.content = "const a = 1;\nconst b = 2;\n";
    flushSync();
    nextFrame();

    expect(highlightAuto).not.toHaveBeenCalled();
    expect(highlight).not.toHaveBeenCalled();
    expect(code()?.textContent).toBe("const a = 1;\nconst b = 2;\n");
    expect(code()?.querySelector("span")).toBeNull();
  });

  it("highlights completed lines at most once per frame and leaves the partial line plain", () => {
    const highlight = vi.spyOn(lowlight, "highlight");
    const { props, code } = renderCode({
      language: "typescript",
      content: "const a = 1;\n",
      streaming: true,
    });

    props.content = "const a = 1;\nconst b = 2;\n";
    flushSync();
    props.content = "const a = 1;\nconst b = 2;\nconst c = 3;\nconst d";
    flushSync();

    expect(highlight).not.toHaveBeenCalled();
    expect(code()?.textContent).toBe("const a = 1;\nconst b = 2;\nconst c = 3;\nconst d");

    nextFrame();

    expect(highlight).toHaveBeenCalledTimes(1);
    expect(highlight).toHaveBeenCalledWith(
      "typescript",
      "const a = 1;\nconst b = 2;\nconst c = 3;\n",
    );
    expect(code()?.querySelector(".hljs-keyword")).not.toBeNull();
    expect(plainTextChildren(code())).toContain("const d");
    expect(code()?.textContent).toBe("const a = 1;\nconst b = 2;\nconst c = 3;\nconst d");

    props.content = "const a = 1;\nconst b = 2;\nconst c = 3;\nconst d = 4";
    flushSync();
    nextFrame();

    expect(highlight).toHaveBeenCalledTimes(1);
  });

  it("runs the auto-detected highlight once the block completes", () => {
    const highlightAuto = vi.spyOn(lowlight, "highlightAuto");
    const { props, code } = renderCode({
      language: null,
      content: "const a = 1;\nconst b",
      streaming: true,
    });

    props.content = "const a = 1;\nconst b = 2;";
    props.streaming = false;
    flushSync();

    expect(highlightAuto).toHaveBeenCalledTimes(1);
    expect(highlightAuto).toHaveBeenCalledWith("const a = 1;\nconst b = 2;");
    expect(code()?.innerHTML).toContain('<span class="hljs-');
  });

  it("finishes with the same markup as a block that never streamed", () => {
    const content = "const a = 1;\nconst b = 2;";
    const streamed = renderCode({
      language: "typescript",
      content: "const a = 1;\n",
      streaming: true,
    });
    const settled = renderCode({ language: "typescript", content, streaming: false });

    nextFrame();
    streamed.props.content = content;
    streamed.props.streaming = false;
    flushSync();

    expect(markup(streamed.code())).toBe(markup(settled.code()));
  });
});

describe("InteractiveCodeBlock without a detected language", () => {
  it("falls back to the escaped source when auto-detection finds nothing", () => {
    vi.spyOn(lowlight, "highlightAuto").mockReturnValue({
      type: "root",
      children: [],
      data: { language: undefined, relevance: 0 },
    });

    const { code } = renderCode({
      language: null,
      content: "frob <qux> & zap",
      streaming: false,
    });

    expect(code()?.textContent).toBe("frob <qux> & zap");
    expect(markup(code())).toBe("frob &lt;qux&gt; &amp; zap");
  });

  it("falls back to the escaped source for a language it does not know", () => {
    vi.spyOn(lowlight, "highlightAuto").mockReturnValue({
      type: "root",
      children: [],
      data: { language: undefined, relevance: 0 },
    });

    const { code } = renderCode({
      language: "not-a-real-language",
      content: "frob qux",
      streaming: false,
    });

    expect(code()?.textContent).toBe("frob qux");
  });
});

describe("InteractiveCodeBlock expansion", () => {
  it("forwards a controlled expansion and its change handler to the shell", () => {
    const onExpandedChange = vi.fn();
    const { props, shell } = renderCode({
      language: "typescript",
      content: "const a = 1;",
      streaming: false,
      expanded: true,
      onExpandedChange,
    });

    expect(shell()?.dataset.expanded).toBe("true");

    shell()?.querySelector<HTMLButtonElement>('[data-testid="code-block-shell-toggle"]')?.click();

    expect(onExpandedChange).toHaveBeenCalledWith(false);

    props.expanded = false;
    flushSync();

    expect(shell()?.dataset.expanded).toBe("false");
  });

  it("leaves expansion to the shell when the host does not control it", () => {
    const { shell } = renderCode({
      language: "typescript",
      content: "const a = 1;",
      streaming: false,
    });

    expect(shell()?.hasAttribute("data-expanded")).toBe(false);
  });
});
