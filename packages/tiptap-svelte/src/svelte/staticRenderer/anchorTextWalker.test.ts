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
import { interactiveNodeRenderers } from "./interactiveNodeRenderers";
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
  it.each([false, true])(
    "keeps message chip and block anchors neutral with node-view wrappers %s",
    (wrapped) => {
      const attrs = {
        provider: "reintersect",
        identifier: "message:message_1",
        url: "https://app.reintersect.com/circles/acme#chat-message_1",
        title: "Cached private message prose",
      };
      const document = {
        type: "doc",
        content: [
          paragraph(text("See "), { type: "externalReference", attrs }, text(" before deploying.")),
          { type: "referenceBlock", attrs },
          paragraph(text("Done")),
        ],
      };
      const container = window.document.createElement("div");
      const reference = (type: string) =>
        `<${type === "externalReference" ? "span" : "div"} data-type="${type}" data-provider="reintersect" data-identifier="message:message_1" data-url="${attrs.url}" data-title="${attrs.title}">Live private message body and author</${type === "externalReference" ? "span" : "div"}>`;
      const chip = reference("externalReference");
      const block = reference("referenceBlock");

      container.innerHTML = [
        `<p>See ${wrapped ? wrapper("externalReference", true, chip) : chip} before deploying.</p>`,
        wrapped ? wrapper("referenceBlock", false, block) : block,
        "<p>Done</p>",
      ].join("");

      expect(buildAnchorTextIndex(container).text).toBe(projectAnchorText(document));
      expect(buildAnchorTextIndex(container).text).toBe(
        "See Message before deploying.\nMessage\nDone\n",
      );

      const range = buildAnchorTextIndex(container).rangeFromOffsets(4, 11);

      expect(range && anchorFromRange({ container, range })?.exact).toBe("Message");
    },
  );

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

const WIDGET_FIXTURE: JSONContent = {
  type: "doc",
  content: [
    paragraph(text("Before the card")),
    {
      type: "referenceBlock",
      attrs: {
        provider: "github",
        identifier: "acme/api#12",
        url: "https://github.com/acme/api/pull/12",
        title: "Retry uploads",
      },
    },
    { type: "image", attrs: { id: "upload-1", title: "photo.png", src: null } },
    paragraph(
      text("Ping "),
      {
        type: "mention",
        attrs: { id: "member-ada", text: "Ada Lovelace", itemType: "person" },
      },
      text(" and "),
      { type: "customEmoji", attrs: { id: "emoji-shipit", name: "shipit" } },
      text(" done"),
    ),
    { type: "codeBlock", attrs: { language: null }, content: [text("const a = 1;")] },
    paragraph(text("After the card")),
  ],
};

const wrapper = (type: string, inline: boolean, html: string) =>
  `<${inline ? "span" : "div"} data-node-view-wrapper="" data-node-type="${type}">${html}</${inline ? "span" : "div"}>`;

const widgetContainer = () => {
  const container = document.createElement("div");

  container.innerHTML = [
    "<p>Before the card</p>",
    wrapper(
      "referenceBlock",
      false,
      "<div><p>Retry uploads</p><ul><li>build</li><li>test</li></ul><blockquote><p>Looks good</p></blockquote></div>",
    ),
    wrapper("image", false, "<figure><p>Image failed to load</p></figure>"),
    [
      "<p>Ping ",
      wrapper(
        "mention",
        true,
        '<span data-type="mention" data-id="member-ada" data-text="Ada Lovelace" data-mention-type="person">@Ada</span>',
      ),
      " and ",
      wrapper(
        "customEmoji",
        true,
        '<span data-type="customEmoji" data-id="emoji-shipit" data-name="shipit">:shipit:</span>',
      ),
      " done</p>",
    ].join(""),
    wrapper("codeBlock", false, "<pre><code><span>const</span> a = <span>1</span>;</code></pre>"),
    "<p>After the card</p>",
  ].join("");
  document.body.append(container);
  return container;
};

describe("opaque node view wrappers", () => {
  it("ignores widget text and matches the JSON projection", () => {
    const projected = buildAnchorTextIndex(widgetContainer()).text;

    expect(projected).toBe(projectAnchorText(WIDGET_FIXTURE));
    expect(projected).toBe(
      "Before the card\nPing @Ada Lovelace and  done\nconst a = 1;\nAfter the card\n",
    );
  });

  it("ignores a loaded custom emoji the same way as a missing one", () => {
    const container = widgetContainer();
    const emoji = container.querySelector('[data-type="customEmoji"]');

    emoji?.replaceChildren(Object.assign(document.createElement("img"), { alt: "shipit" }));

    expect(buildAnchorTextIndex(container).text).toBe(projectAnchorText(WIDGET_FIXTURE));
  });

  it("ends a selection that reaches into a card at the following block", () => {
    const container = widgetContainer();
    const before = textNodeContaining(container, "Before the card");
    const inside = textNodeContaining(container, "Retry uploads");
    const index = buildAnchorTextIndex(container);

    expect(index.offsetsFromRange(rangeBetween([before, 7], [inside, 5]))).toEqual({
      start: 7,
      end: 16,
    });
    expect(index.text.slice(7, 16)).toBe("the card\n");
  });

  it("produces no anchor for a selection wholly inside a card", () => {
    const container = widgetContainer();
    const inside = textNodeContaining(container, "Retry uploads");

    expect(
      anchorFromRange({ container, range: rangeBetween([inside, 0], [inside, 5]) }),
    ).toBeNull();
  });

  it.each(Object.keys(interactiveNodeRenderers))(
    "either walks into %s or that node type projects no text of its own",
    (type) => {
      const container = document.createElement("div");

      container.innerHTML = wrapper(type, false, "<p>probe</p>");

      const walked = buildAnchorTextIndex(container).text.includes("probe");
      const projectsText = projectAnchorText({ type: "doc", content: [{ type }] }) !== "";

      expect(walked || !projectsText).toBe(true);
    },
  );

  it("still walks into editor node views that carry no node type", () => {
    const container = document.createElement("div");

    container.innerHTML = '<p>Keep <span data-node-view-wrapper="">this</span></p>';

    expect(buildAnchorTextIndex(container).text).toBe("Keep this\n");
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
