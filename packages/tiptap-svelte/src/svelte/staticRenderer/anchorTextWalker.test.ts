// @vitest-environment jsdom

import type { JSONContent } from "@tiptap/core";
import { projectAnchorText } from "@reintersect/tiptap/isomorphic";
import { ZERO_CONTEXT_KEY } from "@reintersect/zero-svelte";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  anchorFromRange,
  buildAnchorTextIndex,
  rangeFromAnchor,
  snapRangeToWords,
} from "./anchorTextWalker";
import InteractiveContent from "./InteractiveContent.svelte";
import { renderStaticHTML } from "./staticRenderCache";

const uiStubs = vi.hoisted(() => {
  const create = () => {
    const Inert = () => undefined;

    return {
      AsyncActionButton: Inert,
      Button: Inert,
      cn: (...classes: unknown[]) => classes.filter(Boolean).join(" "),
      copyTextToClipboard: Inert,
      ProgressiveBlur: Inert,
      Select: { Root: Inert, Trigger: Inert, Content: Inert, Item: Inert },
      Tooltip: { Root: Inert, Trigger: Inert, Content: Inert },
      useActionFeedback: () => ({ current: null, trigger: Inert }),
      useIsPhone: () => ({ current: false }),
    };
  };
  const cache: { stubs?: Promise<Awaited<ReturnType<typeof create>>> } = {};

  return () => (cache.stubs ??= Promise.resolve(create()));
});

vi.mock("@reintersect/ui/utils", async (importOriginal) => {
  const { cn } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), cn };
});
vi.mock("@reintersect/ui/clipboard", async (importOriginal) => {
  const { copyTextToClipboard } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), copyTextToClipboard };
});
vi.mock("@reintersect/ui/useActionFeedback", async (importOriginal) => {
  const { useActionFeedback } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), useActionFeedback };
});
vi.mock("@reintersect/ui/isMobile", async (importOriginal) => {
  const { useIsPhone } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), useIsPhone };
});
vi.mock("@reintersect/ui/components/AsyncActionButton", async () => ({
  default: (await uiStubs()).AsyncActionButton,
}));
vi.mock("@reintersect/ui/components/Button", async () => ({ default: (await uiStubs()).Button }));
vi.mock("@reintersect/ui/components/ProgressiveBlur", async () => ({
  default: (await uiStubs()).ProgressiveBlur,
}));
vi.mock("@reintersect/ui/components/Select", async () => (await uiStubs()).Select);
vi.mock("@reintersect/ui/components/Tooltip", async () => (await uiStubs()).Tooltip);

const RICH_CONTENT_INTERACTIVE_KEY = Symbol.for("@reintersect/tiptap/rich-content-interactive");

const text = (value: string, marks?: JSONContent["marks"]): JSONContent => ({
  type: "text",
  text: value,
  ...(marks ? { marks } : {}),
});

const paragraph = (...content: JSONContent[]): JSONContent => ({ type: "paragraph", content });

const fixture: JSONContent = {
  type: "doc",
  content: [
    paragraph(
      text("Hello "),
      text("bold", [{ type: "bold" }]),
      text(" and "),
      text("italic", [{ type: "italic" }]),
      text(" with "),
      text("code", [{ type: "code" }]),
    ),
    { type: "heading", attrs: { level: 2 }, content: [text("A heading")] },
    {
      type: "bulletList",
      content: [
        { type: "listItem", content: [paragraph(text("First item"))] },
        { type: "listItem", content: [paragraph(text("Second item"))] },
      ],
    },
    { type: "blockquote", content: [paragraph(text("Quoted words"))] },
    { type: "codeBlock", attrs: { language: null }, content: [text("const a = 1;")] },
    paragraph(text("Line one"), { type: "hardBreak" }, text("line two")),
    paragraph(
      text("Ping "),
      {
        type: "mention",
        attrs: {
          id: "member-ada",
          text: "Ada Lovelace",
          itemType: "person",
          emoji: null,
          contextLabel: null,
        },
      },
      text(" about "),
      {
        type: "externalReference",
        attrs: {
          provider: "linear",
          identifier: "REI-123",
          url: "https://linear.app/reintersect/issue/REI-123",
          title: "Example issue",
        },
      },
      text(" "),
      { type: "emoji", attrs: { name: "smile" } },
      text(" done"),
    ),
  ],
};

const mounted: Array<ReturnType<typeof mount>> = [];

const staticContainer = (content: JSONContent = fixture) => {
  const container = document.createElement("div");

  container.innerHTML = renderStaticHTML({
    content,
    type: "comments",
    config: { editable: false },
    memoKey: `anchor-${JSON.stringify(content).length}`,
  });
  document.body.append(container);
  return container;
};

const interactiveContainer = () => {
  const target = document.createElement("div");

  document.body.append(target);
  mounted.push(
    mount(InteractiveContent, {
      target,
      props: { content: fixture, type: "comments", config: { editable: false } },
      context: new Map<unknown, unknown>([
        [RICH_CONTENT_INTERACTIVE_KEY, { current: false }],
        [ZERO_CONTEXT_KEY, { context: { memberId: "member-self" } }],
      ]),
    }),
  );
  flushSync();
  return target;
};

const textNodes = (node: Node): Text[] =>
  node instanceof Text ? [node] : Array.from(node.childNodes).flatMap(textNodes);

const textNodeContaining = (container: HTMLElement, needle: string) => {
  const node = textNodes(container).find((candidate) => candidate.data.includes(needle));

  if (!node) throw new Error(`No text node contains ${needle}`);
  return node;
};

const rangeBetween = (start: [Node, number], end: [Node, number]) => {
  const range = document.createRange();

  range.setStart(...start);
  range.setEnd(...end);
  return range;
};

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
});

describe("buildAnchorTextIndex", () => {
  it("matches the JSON projection for static HTML", () => {
    expect(buildAnchorTextIndex(staticContainer()).text).toBe(projectAnchorText(fixture));
  });

  it("matches the JSON projection for the static-variant interactive tree", () => {
    expect(buildAnchorTextIndex(interactiveContainer()).text).toBe(projectAnchorText(fixture));
  });

  it("projects the fixture tokens the way the JSON projection does", () => {
    const projected = buildAnchorTextIndex(staticContainer()).text;

    expect(projected).toContain("Ping @Ada Lovelace about REI-123 · Example issue");
    expect(projected).toContain("😄 done\n");
    expect(projected).toContain("Line one\nline two\n");
  });

  it("skips UI chrome, hidden markup and quote blocks", () => {
    const container = document.createElement("div");

    container.innerHTML = [
      '<p>Keep <button>Press</button>this<span aria-hidden="true">hidden</span></p>',
      "<div data-rei-copy-ignore><p>Toolbar</p></div>",
      '<blockquote data-quote=""><p>Quoted source</p></blockquote>',
      '<p>tail<span class="sr-only">screen reader</span></p>',
    ].join("\n");

    expect(buildAnchorTextIndex(container).text).toBe("Keep this\ntail\n");
  });
});

describe("anchor round trip", () => {
  const roundTrip = (container: HTMLElement, range: Range) => {
    const index = buildAnchorTextIndex(container);
    const offsets = index.offsetsFromRange(range);
    const anchor = anchorFromRange({ container, range });
    const restored = anchor ? rangeFromAnchor({ container, anchor }) : null;

    return {
      offsets,
      exact: anchor?.exact,
      restored: restored ? index.offsetsFromRange(restored) : null,
    };
  };

  it("restores a selection inside one paragraph", () => {
    const container = staticContainer();
    const node = textNodeContaining(container, "First item");
    const result = roundTrip(container, rangeBetween([node, 0], [node, 5]));

    expect(result.exact).toBe("First");
    expect(result.restored).toEqual(result.offsets);
  });

  it("restores a selection across two paragraphs", () => {
    const container = staticContainer();
    const first = textNodeContaining(container, "First item");
    const second = textNodeContaining(container, "Second item");
    const result = roundTrip(container, rangeBetween([first, 6], [second, 6]));

    expect(result.exact).toBe("item\n\nSecond");
    expect(result.restored).toEqual(result.offsets);
  });

  it("snaps a selection starting inside a mention to the whole token", () => {
    const container = staticContainer();
    const mentionText = textNodeContaining(container, "Ada");
    const about = textNodeContaining(container, " about ");
    const result = roundTrip(container, rangeBetween([mentionText, 3], [about, 6]));

    expect(result.exact).toBe("@Ada Lovelace about");
    expect(result.restored).toEqual(result.offsets);
  });

  it("returns null for ranges outside the container and out-of-bounds offsets", () => {
    const container = staticContainer();
    const outside = document.createElement("p");

    outside.textContent = "elsewhere";
    document.body.append(outside);

    const index = buildAnchorTextIndex(container);

    expect(index.offsetsFromRange(rangeBetween([outside, 0], [outside, 1]))).toBeNull();
    expect(index.rangeFromOffsets(0, index.text.length + 1)).toBeNull();
    expect(
      anchorFromRange({ container, range: rangeBetween([container, 0], [container, 0]) }),
    ).toBeNull();
  });
});

describe("snapRangeToWords", () => {
  const snappedText = (container: HTMLElement, range: Range) => {
    const snapped = snapRangeToWords({ container, range });
    const index = buildAnchorTextIndex(container);
    const offsets = snapped ? index.offsetsFromRange(snapped) : null;

    return offsets ? index.text.slice(offsets.start, offsets.end) : null;
  };

  it("extends both edges of a selection to whole words across formatting", () => {
    const container = staticContainer();
    const hello = textNodeContaining(container, "Hello ");
    const and = textNodeContaining(container, " and ");

    expect(snappedText(container, rangeBetween([hello, 2], [and, 3]))).toBe("Hello bold and");
  });

  it("trims whitespace and keeps an exact selection unchanged", () => {
    const container = staticContainer();
    const node = textNodeContaining(container, "Second item");

    expect(snappedText(container, rangeBetween([node, 0], [node, 6]))).toBe("Second");
    expect(snappedText(container, rangeBetween([node, 6], [node, 9]))).toBe("item");
  });

  it("returns null for a whitespace-only selection", () => {
    const container = staticContainer();
    const node = textNodeContaining(container, "Second item");

    expect(snapRangeToWords({ container, range: rangeBetween([node, 6], [node, 7]) })).toBeNull();
  });

  it("leaves the exact selection to anchorFromRange", () => {
    const container = staticContainer();
    const node = textNodeContaining(container, "First item");

    expect(anchorFromRange({ container, range: rangeBetween([node, 1], [node, 3]) })?.exact).toBe(
      "ir",
    );
  });
});
