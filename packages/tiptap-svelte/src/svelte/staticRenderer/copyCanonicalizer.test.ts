// @vitest-environment jsdom
import type { JSONContent } from "@tiptap/core";
import {
  canonicalizeTextAnchor,
  getBaseExtensions,
  getQuoteNodes,
  projectAnchorText,
  TiptapDocumentValidationSchema,
} from "@reintersect/tiptap/isomorphic";
import { sanitizeSharedDocument, sanitizeViewerDocument } from "@reintersect/tiptap/server";
import { generateHTML, generateJSON } from "@tiptap/html/server";
import { HashMap, HashSet, Schema } from "effect";
import { describe, expect, it, vi } from "vitest";
import { buildClipboardPayload, handleCanonicalCopy } from "./copyCanonicalizer";

const CONTENT_HTML =
  '<h2 class="tiptap-heading">External signals</h2><p><strong>Hiring pace</strong> is accelerating</p><ul><li><p>one</p></li><li><p>two</p></li></ul>';

const RENDERED_QUOTE_HTML =
  '<blockquote class="notiptap rei-quote" data-quote=""><div class="rei-quote-rail" aria-hidden="true"></div><div class="rei-quote-column"><div class="rei-quote-meta"><span class="rei-quote-label">Quoted</span></div><div class="rei-quote-body"><p>Older words</p></div><a class="rei-quote-source"></a></div></blockquote>';

const setup = () => {
  document.body.innerHTML = `<div id="container"><div class="tiptapEditor read-only">${CONTENT_HTML}</div></div><p id="outside">outside</p>`;
  const container = document.querySelector<HTMLElement>("#container");
  const editor = document.querySelector<HTMLElement>(".tiptapEditor");
  if (!(container && editor)) throw new Error("fixture failed to mount");
  return { container, editor };
};

const rangeOverNodeContents = (node: Node) => {
  const range = node.ownerDocument?.createRange() ?? document.createRange();
  range.selectNodeContents(node);
  return range;
};

describe("buildClipboardPayload", () => {
  it("copies a sanitized viewer message reference with an anchor valid for native and mirrored sources", () => {
    const { container, editor } = setup();
    const native: JSONContent = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "See ", marks: [{ type: "bold" }] },
            {
              type: "externalReference",
              attrs: {
                provider: "reintersect",
                identifier: "message:message_1",
                url: "https://app.reintersect.com/circles/product#chat-message_1",
                title: "Message",
              },
            },
            { type: "text", text: " before deploying." },
          ],
        },
      ],
    };
    const scope = {
      teamId: "circle_host",
      sharedIds: HashSet.empty<string>(),
      calls: HashMap.empty(),
      decisions: HashMap.empty(),
      messages: HashMap.make(["message_1", { url: "/connect/conn_1/key_1?message=message_1" }]),
      conversationUrl: (postId: string) => `/connect/conn_1/key_1/c/${postId}`,
    };
    const viewer = sanitizeViewerDocument(scope, native);
    const mirrored = sanitizeSharedDocument(scope, native);
    const extensions = getBaseExtensions({ type: "comments" });

    container.dataset.anchorKind = "reply";
    container.dataset.anchorId = "source-message";
    editor.innerHTML = generateHTML(viewer, extensions);

    const selection = document.getSelection();

    selection?.removeAllRanges();
    selection?.addRange(rangeOverNodeContents(editor));

    const clipboard = new Map<string, string>();
    const event = new Event("copy", { cancelable: true }) as ClipboardEvent;

    Object.defineProperty(event, "clipboardData", {
      value: { setData: (type: string, value: string) => clipboard.set(type, value) },
    });
    expect(handleCanonicalCopy(event, container)).toBe(true);

    const copied = generateJSON(clipboard.get("text/html") ?? "", extensions);
    const [quote] = getQuoteNodes(copied);
    if (!quote) throw new Error("copied viewer quote not found");

    expect(quote?.attrs?.source).toEqual({ kind: "reply", id: "source-message" });
    expect(quote?.attrs?.anchor.exact).toBe("See Message before deploying.\n");
    expect(quote?.content?.[0]?.content?.[0]?.marks).toEqual([{ type: "bold" }]);

    for (const source of [native, mirrored]) {
      expect(projectAnchorText({ type: "doc", content: quote?.content })).toBe(
        projectAnchorText(source),
      );
      expect(
        canonicalizeTextAnchor({ text: projectAnchorText(source), anchor: quote?.attrs?.anchor })
          ._tag,
      ).toBe("canonical");
    }

    selection?.removeAllRanges();
  });

  it.each([
    [
      "connect",
      "https://shared.reintersect.com/connect/conn_1/key_1?message=message_1#chat-message_1",
    ],
    ["connect relative", "/connect/conn_1/key_1?message=message_1#chat-message_1"],
    ["public", "#chat-message_1"],
  ])("round-trips authorized %s message references as neutral ordinary links", (_host, url) => {
    const { container, editor } = setup();
    const attrs = {
      provider: "reintersect",
      identifier: "message:message_1",
      url: "https://app.reintersect.com/circles/product#chat-message_1",
      title: "Source-only cached message prose",
    };
    const scope = {
      teamId: "circle_host",
      sharedIds: HashSet.empty<string>(),
      calls: HashMap.empty(),
      decisions: HashMap.empty(),
      messages: HashMap.make(["message_1", { url }]),
      conversationUrl: (postId: string) => `/connect/conn_1/key_1/c/${postId}`,
    };
    const sanitized = sanitizeViewerDocument(scope, {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "externalReference", attrs }] },
        { type: "referenceBlock", attrs },
      ],
    });
    const extensions = getBaseExtensions({ type: "comments" });

    editor.innerHTML = generateHTML(sanitized, extensions);

    expect(Array.from(editor.querySelectorAll("a"), (link) => link.getAttribute("href"))).toEqual([
      url,
      url,
    ]);
    expect(editor.textContent).toBe("MessageMessage");

    const payload = buildClipboardPayload({
      ranges: [rangeOverNodeContents(editor)],
      container,
      plainText: "Message\nMessage",
    });
    const copied = generateJSON(payload?.html ?? "", extensions);

    expect(payload?.text).toBe("Message\nMessage");
    expect(payload?.html).not.toContain("data-provider");
    expect(JSON.stringify(payload)).not.toContain("Source-only");
    expect(copied).toMatchObject(sanitized);
    expect(Schema.is(TiptapDocumentValidationSchema)({ type: "comments", document: copied })).toBe(
      true,
    );
    expect(generateJSON(generateHTML(copied, extensions), extensions)).toStrictEqual(copied);
  });

  it("keeps explicit Copy text rich without attributing the containing chat message", () => {
    const { container, editor } = setup();
    container.dataset.anchorKind = "reply";
    container.dataset.anchorId = "chat-message";
    editor.innerHTML =
      '<p><strong>Ship it</strong> <a href="https://example.com">on Friday</a></p>';

    const payload = buildClipboardPayload({
      ranges: [rangeOverNodeContents(editor)],
      container,
      plainText: "Ship it on Friday",
    });
    const copied = generateJSON(payload?.html ?? "", getBaseExtensions({ type: "comments" }));

    expect(payload?.text).toBe("Ship it on Friday");
    expect(payload?.html).not.toContain("data-quote-source");
    expect(copied.content).toMatchObject([
      {
        type: "paragraph",
        content: [
          { type: "text", text: "Ship it", marks: [{ type: "bold" }] },
          { type: "text", text: " " },
          { type: "text", text: "on Friday", marks: [{ type: "link" }] },
        ],
      },
    ]);
  });

  it.each([true, false])("preserves selected images with gallery controls: %s", (interactive) => {
    const { container, editor } = setup();
    const image =
      '<img src="https://example.com/image.png" id="upload-1" width="640" height="480">';
    const rendered = interactive
      ? `<button class="image-gallery-trigger"><picture>${image}</picture></button>`
      : `<div><picture>${image}</picture></div>`;
    editor.innerHTML = `<p>before</p><div class="tiptap-image">${rendered}</div><p>after</p><button>Remove</button>`;
    const payload = buildClipboardPayload({
      ranges: [rangeOverNodeContents(editor)],
      container,
      plainText: "before\nafter",
    });

    expect(payload?.html).not.toContain("<button");
    const content: JSONContent = generateJSON(
      payload?.html ?? "",
      getBaseExtensions({ type: "posts" }),
    );
    expect(content.content?.map((node) => node.type)).toEqual(["paragraph", "image", "paragraph"]);
    expect(content.content?.[1]?.attrs).toMatchObject({
      id: "upload-1",
      src: "https://example.com/image.png",
      width: 640,
      height: 480,
    });
  });

  it("copies a partial issue selection as one canonical reference with its URL", () => {
    const { container, editor } = setup();
    editor.innerHTML =
      '<p><a data-type="externalReference" data-provider="linear" data-identifier="REI-123" data-url="https://linear.app/acme/issue/REI-123" data-title="Fix retries"><svg aria-hidden="true"></svg><span>REI-123 · Fix retries</span></a></p>';
    const label = editor.querySelector("a > span")?.firstChild;
    if (!label) throw new Error("reference label missing");
    const range = document.createRange();
    range.setStart(label, 2);
    range.setEnd(label, 5);
    const payload = buildClipboardPayload({ ranges: [range], container, plainText: "I-1" });

    expect(payload?.text).toBe("REI-123 · Fix retries (https://linear.app/acme/issue/REI-123)");
    expect(payload?.html).toContain('data-type="externalReference"');
    expect(payload?.html).toContain('data-url="https://linear.app/acme/issue/REI-123"');
    expect(payload?.html).not.toContain("<svg");
    expect(payload?.html).not.toContain("<a");
  });
  it("copies a rendered reference block as the canonical block markup", () => {
    const { container, editor } = setup();
    editor.innerHTML =
      '<p>before</p><div data-node-view-wrapper=""><div class="rounded-xl border" data-type="referenceBlock" data-provider="linear" data-identifier="REI-123" data-url="https://linear.app/acme/issue/REI-123" data-title="Fix retries" data-reference-block-branch="ready"><header><svg aria-hidden="true"></svg><span>Linear issue</span><button>More</button></header><h3>Fix retries</h3><p>Retries back off now.</p><a href="https://linear.app/acme/issue/REI-123">Open in Linear</a></div></div><p>after</p>';
    const payload = buildClipboardPayload({
      ranges: [rangeOverNodeContents(editor)],
      container,
      plainText: "before\nLinear issue\nFix retries\nafter",
    });

    expect(payload?.html).toBe(
      '<div data-rei-content="1"><p>before</p><div data-node-view-wrapper=""><div data-type="referenceBlock" data-provider="linear" data-identifier="REI-123" data-url="https://linear.app/acme/issue/REI-123" data-title="Fix retries"><a href="https://linear.app/acme/issue/REI-123">REI-123 · Fix retries</a></div></div><p>after</p></div>',
    );
    expect(payload?.text).toBe(
      "before\nREI-123 · Fix retries (https://linear.app/acme/issue/REI-123)\nafter",
    );
  });

  it("wraps a full selection in the origin marker without leaking wrapper divs", () => {
    const { container, editor } = setup();
    const payload = buildClipboardPayload({
      ranges: [rangeOverNodeContents(editor)],
      container,
      plainText: "External signals\nHiring pace is accelerating\none\ntwo",
    });

    expect(payload?.html).toBe(`<div data-rei-content="1">${CONTENT_HTML}</div>`);
    expect(payload?.html).not.toContain("tiptapEditor");
    expect(payload?.text).toBe("External signals\nHiring pace is accelerating\none\ntwo");
  });

  it("re-wraps partial selections in their semantic ancestors", () => {
    const { container } = setup();
    const itemText = document.querySelector("li > p")?.firstChild;
    if (!itemText) throw new Error("list item text not found");
    const range = document.createRange();
    range.setStart(itemText, 0);
    range.setEnd(itemText, 3);

    const payload = buildClipboardPayload({ ranges: [range], container, plainText: "one" });

    expect(payload?.html).toBe('<div data-rei-content="1"><ul><li><p>one</p></li></ul></div>');
  });

  it("keeps mark context when selecting inside a strong element", () => {
    const { container } = setup();
    const strongText = document.querySelector("strong")?.firstChild;
    if (!strongText) throw new Error("strong text not found");
    const range = document.createRange();
    range.setStart(strongText, 0);
    range.setEnd(strongText, 6);

    const payload = buildClipboardPayload({ ranges: [range], container, plainText: "Hiring" });

    expect(payload?.html).toBe('<div data-rei-content="1"><p><strong>Hiring</strong></p></div>');
  });

  it("returns null when the selection reaches outside the container", () => {
    const { container } = setup();
    const payload = buildClipboardPayload({
      ranges: [rangeOverNodeContents(document.body)],
      container,
      plainText: "everything",
    });

    expect(payload).toBeNull();
  });

  it("returns null for empty or collapsed selections", () => {
    const { container, editor } = setup();
    const collapsed = document.createRange();
    collapsed.setStart(editor, 0);
    collapsed.collapse(true);

    expect(buildClipboardPayload({ ranges: [], container, plainText: "" })).toBeNull();
    expect(buildClipboardPayload({ ranges: [collapsed], container, plainText: "" })).toBeNull();
  });

  it("serializes multiple ranges in order under one marker root", () => {
    const { container } = setup();
    const heading = document.querySelector("h2");
    const secondItem = document.querySelectorAll("li").item(1);
    if (!(heading && secondItem)) throw new Error("fixture nodes not found");

    const payload = buildClipboardPayload({
      ranges: [rangeOverNodeContents(heading), rangeOverNodeContents(secondItem)],
      container,
      plainText: "External signals\ntwo",
    });

    expect(payload?.html).toBe(
      '<div data-rei-content="1"><h2 class="tiptap-heading">External signals</h2><ul><li><p>two</p></li></ul></div>',
    );
  });

  it("falls back to textContent when plainText is empty", () => {
    const { container } = setup();
    const heading = document.querySelector("h2");
    if (!heading) throw new Error("heading not found");

    const payload = buildClipboardPayload({
      ranges: [rangeOverNodeContents(heading)],
      container,
      plainText: "",
    });

    expect(payload?.text).toBe("External signals");
  });

  it("scrubs buttons, aria-hidden, and copy-ignored chrome from the payload", () => {
    const { container, editor } = setup();
    editor.insertAdjacentHTML(
      "beforeend",
      '<div><pre><code>const x = 1;</code><button>copy</button><span aria-hidden="true">chrome</span><span data-rei-copy-ignore>JavaScript</span></pre></div>',
    );

    const payload = buildClipboardPayload({
      ranges: [rangeOverNodeContents(editor)],
      container,
      plainText: "",
    });

    expect(payload?.html).toContain("const x = 1;");
    expect(payload?.html).not.toContain("<button>");
    expect(payload?.html).not.toContain("chrome");
    expect(payload?.html).not.toContain("JavaScript");
  });

  it("drops rendered quotes from a copy that spans them", () => {
    const { container, editor } = setup();
    editor.insertAdjacentHTML("afterbegin", RENDERED_QUOTE_HTML);

    const payload = buildClipboardPayload({
      ranges: [rangeOverNodeContents(editor)],
      container,
      plainText: "",
    });
    const parsed = new DOMParser().parseFromString(payload?.html ?? "", "text/html");

    expect(parsed.querySelector("[data-quote]")).toBeNull();
    expect(payload?.html).not.toContain("Older words");
    expect(payload?.html).toContain("External signals");
  });

  it("copies text inside a rendered quote body without the quote shell", () => {
    const { container, editor } = setup();
    editor.insertAdjacentHTML("afterbegin", RENDERED_QUOTE_HTML);
    const quoted = editor.querySelector(".rei-quote-body p")?.firstChild;
    if (!quoted) throw new Error("quoted text not found");
    const range = document.createRange();
    range.setStart(quoted, 0);
    range.setEnd(quoted, 5);

    const payload = buildClipboardPayload({ ranges: [range], container, plainText: "Older" });

    expect(payload?.html).toBe('<div data-rei-content="1"><p>Older</p></div>');
  });

  it("promotes a partial mention selection to canonical mention markup", () => {
    const { container, editor } = setup();
    editor.insertAdjacentHTML(
      "beforeend",
      '<p>before <a class="mention-chip inline-flex" href="/people/u1" draggable="false" aria-label="Person mention: Ada" data-type="mention" data-id="u1" data-text="Ada" data-mention-type="person"><span class="avatar"><img alt="Ada profile" src="avatar.png"></span><span class="label">Ada</span></a> after</p>',
    );
    const labelText = editor.querySelector(".label")?.firstChild;
    if (!labelText) throw new Error("mention label not found");
    const range = document.createRange();
    range.setStart(labelText, 1);
    range.setEnd(labelText, 3);

    const payload = buildClipboardPayload({ ranges: [range], container, plainText: "da" });

    expect(payload?.html).toContain(
      '<span data-type="mention" data-id="u1" data-text="Ada" data-mention-type="person">@Ada</span>',
    );
    expect(payload?.html).not.toContain("href=");
    expect(payload?.html).not.toContain("mention-chip");
    expect(payload?.html).not.toContain("role=");
    expect(payload?.html).not.toContain("<img");
    expect(payload?.text).toBe("@Ada");
  });

  it("copies a rendered custom emoji as its canonical shortcode markup", () => {
    const { container, editor } = setup();
    editor.innerHTML =
      '<p>ship <span role="button" tabindex="0" aria-label=":shipit: custom emoji" class="custom-emoji-node inline-block" data-type="customEmoji" data-id="emoji-shipit" data-name="shipit"><img alt=":shipit:" src="shipit.png"></span> now</p>';
    const paragraph = editor.querySelector("p");
    if (!paragraph) throw new Error("paragraph not found");

    const payload = buildClipboardPayload({
      ranges: [rangeOverNodeContents(paragraph)],
      container,
      plainText: "ship  now",
    });

    expect(payload?.html).toBe(
      '<div data-rei-content="1"><p>ship <span data-type="customEmoji" data-id="emoji-shipit" data-name="shipit">:shipit:</span> now</p></div>',
    );
    expect(payload?.text).toBe("ship :shipit: now");
  });

  it("preserves empty paragraphs when canonicalizing mention text", () => {
    const { container, editor } = setup();
    editor.innerHTML =
      '<p>before <span data-type="mention" data-id="u1" data-text="Ada" data-mention-type="person">Ada</span></p><p></p><p>after</p>';

    const payload = buildClipboardPayload({
      ranges: [rangeOverNodeContents(editor)],
      container,
      plainText: "before Ada\n\nafter",
    });

    expect(payload?.text).toBe("before @Ada\n\nafter");
  });

  it("separates details summaries from their content in canonical text", () => {
    const { container, editor } = setup();
    editor.innerHTML =
      '<p>We alert on replica lag, said <span data-type="mention" data-id="u1" data-text="Ada" data-mention-type="person">Ada</span></p><details><summary>Context</summary><div><p>Rejected rely on customer reports.</p></div></details>';

    const payload = buildClipboardPayload({
      ranges: [rangeOverNodeContents(editor)],
      container,
      plainText: "",
    });

    expect(payload?.text).toContain("Context\nRejected rely on customer reports.");
    expect(payload?.text).not.toContain("ContextRejected");
  });

  it("removes mention visuals when a drag starts on the avatar", () => {
    const { container, editor } = setup();
    editor.insertAdjacentHTML(
      "beforeend",
      '<p><a class="mention-chip inline-flex" href="/people/u1" draggable="false" data-type="mention" data-id="u1" data-text="Ada" data-mention-type="person"><span class="avatar"><img alt="Ada profile" src="avatar.png"></span><span class="label">Ada</span></a> trailing</p>',
    );
    const avatar = editor.querySelector(".avatar");
    const paragraphs = editor.querySelectorAll("p");
    const trailing = paragraphs.item(paragraphs.length - 1).lastChild;
    if (!(avatar && trailing instanceof Text)) throw new Error("mention fixture not found");
    const range = document.createRange();
    range.setStartBefore(avatar);
    range.setEnd(trailing, 5);

    const payload = buildClipboardPayload({
      ranges: [range],
      container,
      plainText: "Ada trai",
    });

    expect(payload?.html).toContain('data-type="mention"');
    expect(payload?.html).not.toContain("<img");
    expect(payload?.html).not.toContain("Ada profile");
    expect(payload?.text).toContain("@Ada");
    expect(payload?.text).toContain("trai");
  });

  it("keeps hidden canonical file elements while scrubbing the visible card", () => {
    const { container, editor } = setup();
    editor.insertAdjacentHTML(
      "beforeend",
      '<div><file hidden data-id="f1" data-title="report.pdf" data-size="1024"></file><div data-rei-copy-ignore>report.pdf 1 KB</div></div>',
    );

    const payload = buildClipboardPayload({
      ranges: [rangeOverNodeContents(editor)],
      container,
      plainText: "",
    });

    expect(payload?.html).toContain('<file hidden="" data-id="f1" data-title="report.pdf"');
    expect(payload?.html).not.toContain("1 KB");
  });

  it("preserves canonical file text when the selection also contains a mention", () => {
    const { container, editor } = setup();
    editor.insertAdjacentHTML(
      "beforeend",
      '<section id="mixed-copy"><p><span data-type="mention" data-id="u1" data-text="Ada" data-mention-type="person"><span class="avatar">A</span><span class="label">Ada</span></span></p><div><file hidden data-id="f1" data-title="report.pdf" data-size="1024"></file><div data-rei-copy-ignore>report.pdf 1 KB</div></div></section>',
    );
    const mixedCopy = editor.querySelector("#mixed-copy");
    if (!mixedCopy) throw new Error("mixed copy fixture not found");

    const payload = buildClipboardPayload({
      ranges: [rangeOverNodeContents(mixedCopy)],
      container,
      plainText: "AAda\nreport.pdf 1 KB",
    });

    expect(payload?.html).toContain('data-type="mention"');
    expect(payload?.html).toContain('data-title="report.pdf"');
    expect(payload?.text).toBe("@Ada\nreport.pdf");
  });

  it("round-trips a copied static video as a video node", () => {
    const { container, editor } = setup();
    editor.innerHTML =
      '<div data-node-view-wrapper=""><div data-type="video" data-id="upload-1" data-title="Launch demo" data-size="1048576" data-mime-type="video/mp4" data-duration-ms="83000" data-aspect-ratio="16:9" contenteditable="false" class="rounded-xl"><img src="/asset/thumb/upload-1" alt=""><div aria-hidden="true"><span>play</span></div><div><span>Launch demo</span><span>1:23</span></div></div></div>';

    const payload = buildClipboardPayload({
      ranges: [rangeOverNodeContents(editor)],
      container,
      plainText: "Launch demo1:23",
    });

    expect(payload?.html).toBe(
      '<div data-rei-content="1"><div data-node-view-wrapper=""><div data-type="video" data-id="upload-1" data-title="Launch demo" data-size="1048576" data-mime-type="video/mp4" data-duration-ms="83000" data-aspect-ratio="16:9">▶ Launch demo (1:23)</div></div></div>',
    );
    expect(payload?.text).toBe("▶ Launch demo (1:23)");
    expect(generateJSON(payload?.html ?? "", getBaseExtensions({ type: "posts" }))).toEqual({
      type: "doc",
      content: [
        {
          type: "video",
          attrs: {
            id: "upload-1",
            title: "Launch demo",
            size: 1_048_576,
            type: "video/mp4",
            durationMs: 83_000,
            aspectRatio: "16:9",
          },
        },
      ],
    });
  });

  it("round-trips a copied video without duration or aspect ratio", () => {
    const { container, editor } = setup();
    editor.innerHTML =
      '<div data-type="video" data-id="upload-2" data-title="Raw clip" data-size="2048" data-mime-type="video/quicktime"><img src="/poster" alt=""></div>';

    const payload = buildClipboardPayload({
      ranges: [rangeOverNodeContents(editor)],
      container,
      plainText: "",
    });

    expect(payload?.text).toBe("▶ Raw clip");
    expect(generateJSON(payload?.html ?? "", getBaseExtensions({ type: "posts" }))).toEqual({
      type: "doc",
      content: [
        {
          type: "video",
          attrs: {
            id: "upload-2",
            title: "Raw clip",
            size: 2048,
            type: "video/quicktime",
            durationMs: null,
            aspectRatio: null,
          },
        },
      ],
    });
  });

  it("round-trips a copied live player through its hidden canonical marker", () => {
    const { container, editor } = setup();
    editor.innerHTML =
      '<div data-node-view-wrapper=""><div data-type="video" data-id="upload-3" data-title="Live demo" data-size="4096" data-mime-type="video/mp4" data-duration-ms="42000" data-aspect-ratio="9:16" hidden aria-hidden="true">▶ Live demo (0:42)</div><div data-rei-copy-ignore class="w-full"><button type="button">Play</button><span>0:00 / 0:42</span><div><p>Transcript cue</p></div></div></div>';

    const payload = buildClipboardPayload({
      ranges: [rangeOverNodeContents(editor)],
      container,
      plainText: "0:00 / 0:42Transcript cue",
    });

    expect(payload?.html).toBe(
      '<div data-rei-content="1"><div data-node-view-wrapper=""><div data-type="video" data-id="upload-3" data-title="Live demo" data-size="4096" data-mime-type="video/mp4" data-duration-ms="42000" data-aspect-ratio="9:16">▶ Live demo (0:42)</div></div></div>',
    );
    expect(payload?.text).toBe("▶ Live demo (0:42)");
    expect(generateJSON(payload?.html ?? "", getBaseExtensions({ type: "posts" }))).toEqual({
      type: "doc",
      content: [
        {
          type: "video",
          attrs: {
            id: "upload-3",
            title: "Live demo",
            size: 4096,
            type: "video/mp4",
            durationMs: 42_000,
            aspectRatio: "9:16",
          },
        },
      ],
    });
  });

  it("round-trips a copied editor node view player with size and type", () => {
    const { container, editor } = setup();
    editor.innerHTML =
      '<div data-node-view-wrapper="" role="none" style="white-space: normal;" data-drag-handle="" contenteditable="false" class="relative my-2 w-full"><div data-video-player="" class="rounded-xl transition-shadow ring-2 ring-ring"><div data-type="video" data-id="upload-4" data-title="Editor demo" data-size="8192" data-mime-type="video/webm" data-duration-ms="5000" data-aspect-ratio="4:3" hidden="" aria-hidden="true">▶ Editor demo (0:05)</div><div data-rei-copy-ignore="" class="w-full" style="--video-max-w: 720px; --video-max-h: 540px;"><button type="button">Play</button><span>0:00 / 0:05</span></div></div></div>';

    const payload = buildClipboardPayload({
      ranges: [rangeOverNodeContents(editor)],
      container,
      plainText: "0:00 / 0:05",
    });

    expect(payload?.text).toBe("▶ Editor demo (0:05)");
    expect(generateJSON(payload?.html ?? "", getBaseExtensions({ type: "posts" }))).toEqual({
      type: "doc",
      content: [
        {
          type: "video",
          attrs: {
            id: "upload-4",
            title: "Editor demo",
            size: 8192,
            type: "video/webm",
            durationMs: 5000,
            aspectRatio: "4:3",
          },
        },
      ],
    });
  });

  it("round-trips a copied moment chip as a video moment node", () => {
    const { container, editor } = setup();
    editor.innerHTML =
      '<p>see <span data-node-view-wrapper=""><button type="button" data-type="videoMoment" data-asset-id="upload-1" data-time-ms="42000" data-label="pricing slide" class="mention-chip" aria-label="Play pricing slide at 0:42"><svg aria-hidden="true"></svg><span>0:42</span><span>pricing slide</span></button></span> here</p>';

    const payload = buildClipboardPayload({
      ranges: [rangeOverNodeContents(editor)],
      container,
      plainText: "see 0:42pricing slide here",
    });

    expect(payload?.html).toContain(
      '<span data-type="videoMoment" data-asset-id="upload-1" data-time-ms="42000" data-label="pricing slide">▶ 0:42 pricing slide</span>',
    );
    expect(payload?.html).not.toContain("<button");
    expect(payload?.html).not.toContain("mention-chip");
    expect(payload?.text).toBe("see ▶ 0:42 pricing slide here");
    expect(generateJSON(payload?.html ?? "", getBaseExtensions({ type: "messages" }))).toEqual({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "see " },
            {
              type: "videoMoment",
              attrs: { assetId: "upload-1", timeMs: 42_000, label: "pricing slide" },
            },
            { type: "text", text: " here" },
          ],
        },
      ],
    });
  });

  it("serializes mention text from another document realm", () => {
    const iframe = document.createElement("iframe");
    document.body.append(iframe);
    const foreignDocument = iframe.contentDocument;
    if (!foreignDocument) throw new Error("iframe document not found");
    foreignDocument.body.innerHTML =
      '<div id="container"><p><span data-type="mention" data-id="u1" data-text="Ada" data-mention-type="person"><span class="label">Ada</span></span></p></div>';
    const container = foreignDocument.querySelector<HTMLElement>("#container");
    const labelText = foreignDocument.querySelector(".label")?.firstChild;
    if (!(container && labelText)) throw new Error("foreign document fixture not found");
    const range = foreignDocument.createRange();
    range.selectNodeContents(labelText);

    const payload = buildClipboardPayload({ ranges: [range], container, plainText: "Ada" });

    expect(payload?.text).toBe("@Ada");
    iframe.remove();
  });

  it("stamps start on partially-copied ordered lists", () => {
    const { container, editor } = setup();
    editor.insertAdjacentHTML(
      "beforeend",
      "<ol><li><p>alpha</p></li><li><p>beta</p></li><li><p>gamma</p></li></ol>",
    );
    const [, secondItem, thirdItem] = Array.from(editor.querySelectorAll("ol > li"));
    if (!(secondItem && thirdItem)) throw new Error("list items not found");
    const range = document.createRange();
    range.setStartBefore(secondItem);
    range.setEndAfter(thirdItem);

    const payload = buildClipboardPayload({ ranges: [range], container, plainText: "" });

    expect(payload?.html).toContain('<ol start="2"><li><p>beta</p></li><li><p>gamma</p></li></ol>');
  });

  it("stamps start for selections inside a single ordered-list item", () => {
    const { container, editor } = setup();
    editor.insertAdjacentHTML(
      "beforeend",
      '<ol start="5"><li><p>alpha</p></li><li><p>beta</p></li></ol>',
    );
    const items = editor.querySelectorAll("ol > li");
    const betaText = items.item(1)?.querySelector("p")?.firstChild;
    if (!betaText) throw new Error("list text not found");
    const range = document.createRange();
    range.setStart(betaText, 0);
    range.setEnd(betaText, 4);

    const payload = buildClipboardPayload({ ranges: [range], container, plainText: "" });

    expect(payload?.html).toContain('<ol start="6"><li><p>beta</p></li></ol>');
  });
});

describe("table copies", () => {
  const postExtensions = getBaseExtensions({ type: "posts" });

  const cell = (
    type: "tableHeader" | "tableCell",
    text: string,
    attrs: Record<string, unknown> = {},
  ): JSONContent => ({
    type,
    attrs: { colspan: 1, rowspan: 1, colwidth: null, align: null, ...attrs },
    content: [{ type: "paragraph", content: [{ type: "text", text }] }],
  });

  const TABLE_DOCUMENT: JSONContent = {
    type: "doc",
    content: [
      {
        type: "table",
        content: [
          {
            type: "tableRow",
            content: [
              cell("tableHeader", "Metric", { colwidth: [140] }),
              cell("tableHeader", "Value", { colwidth: [90], align: "right" }),
            ],
          },
          {
            type: "tableRow",
            content: [cell("tableCell", "Revenue and costs", { colspan: 2, colwidth: [140, 90] })],
          },
          {
            type: "tableRow",
            content: [cell("tableCell", "Margin"), cell("tableCell", "12%", { align: "right" })],
          },
        ],
      },
    ],
  };

  const renderTable = () => {
    const { container, editor } = setup();
    editor.innerHTML = generateHTML(TABLE_DOCUMENT, postExtensions);
    const wrapper = editor.querySelector(".tableWrapper");
    const firstCell = editor.querySelector("th");
    if (!(wrapper && firstCell)) throw new Error("rendered table not found");

    firstCell.insertAdjacentHTML("beforeend", '<div class="column-resize-handle"></div>');
    wrapper.insertAdjacentHTML("beforeend", '<div data-table-chrome=""><span>Add row</span></div>');

    return { container, editor };
  };

  it("copies a rendered table as clean table markup the posts schema parses back", () => {
    const { container, editor } = renderTable();

    const payload = buildClipboardPayload({
      ranges: [rangeOverNodeContents(editor)],
      container,
      plainText: "Metric\tValue\nRevenue and costs\nMargin\t12%",
    });

    expect(payload?.html).toContain("<table");
    expect(payload?.html).toContain('colspan="2"');
    expect(payload?.html).not.toContain("tableWrapper");
    expect(payload?.html).not.toContain("column-resize-handle");
    expect(payload?.html).not.toContain("data-table-chrome");
    expect(payload?.html).not.toContain("Add row");
    expect(generateJSON(payload?.html ?? "", postExtensions)).toEqual(TABLE_DOCUMENT);
  });

  it("copies text inside one cell without the table around it", () => {
    const { container, editor } = renderTable();
    const text = editor.querySelector("td p")?.firstChild;
    if (!text) throw new Error("cell text not found");
    const range = document.createRange();
    range.setStart(text, 0);
    range.setEnd(text, 7);

    const payload = buildClipboardPayload({ ranges: [range], container, plainText: "Revenue" });

    expect(payload?.html).toBe('<div data-rei-content="1"><p>Revenue</p></div>');
  });

  it("writes table rows as tab-separated lines in canonical text", () => {
    const { container, editor } = setup();
    editor.innerHTML =
      '<div class="tableWrapper"><table><tbody><tr><th><p>Owner</p></th><th><p>Status</p></th></tr><tr><td><p><span data-type="mention" data-id="u1" data-text="Ada" data-mention-type="person">Ada</span></p></td><td><p>Done</p><p>Shipped</p></td></tr></tbody></table></div>';

    const payload = buildClipboardPayload({
      ranges: [rangeOverNodeContents(editor)],
      container,
      plainText: "Owner\tStatus\nAda\tDone",
    });

    expect(payload?.text).toBe("Owner\tStatus\n@Ada\tDone Shipped");
  });
});

describe("handleCanonicalCopy", () => {
  const makeCopyEvent = () => {
    const setData = vi.fn();
    const preventDefault = vi.fn();
    const event = { clipboardData: { setData }, preventDefault } as unknown as ClipboardEvent;
    return { event, setData, preventDefault };
  };

  it("writes both flavors and prevents native serialization", () => {
    const { container, editor } = setup();
    const selection = document.getSelection();
    if (!selection) throw new Error("no selection");
    selection.removeAllRanges();
    selection.addRange(rangeOverNodeContents(editor));

    const { event, setData, preventDefault } = makeCopyEvent();
    expect(handleCanonicalCopy(event, container)).toBe(true);

    expect(preventDefault).toHaveBeenCalledOnce();
    expect(setData).toHaveBeenCalledWith(
      "text/html",
      expect.stringContaining('data-rei-content="1"'),
    );
    expect(setData).toHaveBeenCalledWith("text/plain", expect.any(String));
  });

  it("does nothing when the selection is outside the container", () => {
    const { container } = setup();
    const outside = document.querySelector("#outside");
    if (!outside) throw new Error("outside node not found");
    const selection = document.getSelection();
    if (!selection) throw new Error("no selection");
    selection.removeAllRanges();
    selection.addRange(rangeOverNodeContents(outside));

    const { event, setData, preventDefault } = makeCopyEvent();
    expect(handleCanonicalCopy(event, container)).toBe(false);
    expect(preventDefault).not.toHaveBeenCalled();
    expect(setData).not.toHaveBeenCalled();
  });
  const copyHtml = (container: HTMLElement, ranges: readonly Range[]) => {
    const selection = {
      isCollapsed: false,
      rangeCount: ranges.length,
      getRangeAt: (index: number) => ranges[index],
      toString: () => ranges.map(String).join(""),
    } as unknown as Selection;
    const getSelection = vi.spyOn(document, "getSelection").mockReturnValue(selection);

    const { event, setData } = makeCopyEvent();
    handleCanonicalCopy(event, container);
    getSelection.mockRestore();
    const html = setData.mock.calls.find(([type]) => type === "text/html")?.[1];
    const root = document.createElement("div");
    root.innerHTML = String(html);
    const payloadRoot = root.firstElementChild;
    if (!payloadRoot) throw new Error("no html payload written");

    return payloadRoot;
  };

  it.each(["post", "reply"])("stamps the %s source and anchor on native copies", (kind) => {
    const { container } = setup();
    container.dataset.anchorKind = kind;
    container.dataset.anchorId = "source-1";
    const strongText = document.querySelector("strong")?.firstChild;
    if (!strongText) throw new Error("strong text not found");
    const range = document.createRange();
    range.setStart(strongText, 0);
    range.setEnd(strongText, 6);

    const payloadRoot = copyHtml(container, [range]);

    expect(JSON.parse(payloadRoot.getAttribute("data-quote-source") ?? "null")).toEqual({
      kind,
      id: "source-1",
    });
    expect(JSON.parse(payloadRoot.getAttribute("data-quote-anchor") ?? "null")).toMatchObject({
      exact: "Hiring",
    });
  });

  it("stamps nothing when the container carries no anchor attributes", () => {
    const { container, editor } = setup();

    const payloadRoot = copyHtml(container, [rangeOverNodeContents(editor)]);

    expect(payloadRoot.hasAttribute("data-quote-source")).toBe(false);
    expect(payloadRoot.hasAttribute("data-quote-anchor")).toBe(false);
  });

  it("stamps nothing for multi-range selections", () => {
    const { container } = setup();
    container.dataset.anchorKind = "post";
    container.dataset.anchorId = "post-1";
    const heading = document.querySelector("h2");
    const secondItem = document.querySelectorAll("li").item(1);
    if (!(heading && secondItem)) throw new Error("fixture nodes not found");

    const payloadRoot = copyHtml(container, [
      rangeOverNodeContents(heading),
      rangeOverNodeContents(secondItem),
    ]);

    expect(payloadRoot.hasAttribute("data-quote-source")).toBe(false);
  });
});
