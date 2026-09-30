// @vitest-environment jsdom
import type { JSONContent } from "@tiptap/core";
import { generateJSON } from "@tiptap/html/server";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { getBaseExtensions } from "#isomorphic/extensions.ts";
import { isQuoteClipboardHtml, QUOTE_CLIPBOARD_SELECTOR } from "#isomorphic/quote/attrs.ts";
import {
  CALL_CLIP_ATTRIBUTE,
  type CallClip,
  type CallClipIdentity,
  callClipHtml,
  callClipQuoteNode,
  callClipsHtml,
  decodeCallClip,
} from "./index";

const APP = "https://app.reintersect.com";

const RECAP = `${APP}/circles/eng/conversation/post_1/call/call_1/summary`;

const transcript: CallClip = {
  source: { _tag: "app", url: RECAP },
  title: "Pricing with Northwind",
  body: {
    _tag: "transcript",
    fromSeq: 4,
    toSeq: 5,
    startMs: 872_000,
    spokenAt: null,
    turns: [
      { name: "Bruno St John", text: "No launch <before> the audit & review." },
      { name: "Fabia", text: "Agreed." },
    ],
  },
  text: "Bruno St John 14:32\nNo launch <before> the audit & review.\nFabia\nAgreed.",
};

const chat: CallClip = {
  source: { _tag: "app", url: RECAP },
  title: "Pricing with Northwind",
  body: {
    _tag: "chat",
    messageId: "msg_1",
    authorName: "Fabia",
    sentAt: 1_790_000_900_000,
    anchor: { exact: 'the deck\nis "ready"', prefix: "", suffix: "", start: 4 },
  },
  text: 'the deck\nis "ready"',
};

const summary: CallClip = {
  source: { _tag: "app", url: RECAP },
  title: "Pricing with Northwind",
  body: {
    _tag: "summary",
    target: { _tag: "debriefCarried", memoryId: "mem_1" },
    lines: ["Northwind quoted $18 per seat.", "They want SOC 2 first."],
  },
  text: "Northwind quoted $18 per seat.\nThey want SOC 2 first.",
};

const plain: CallClip = {
  source: { _tag: "app", url: RECAP },
  title: "Pricing with Northwind",
  body: { _tag: "text", anchor: null },
  text: "Northwind quoted $18 per seat.\n\nThey want SOC 2 first.",
};

const identity: CallClipIdentity = {
  origin: APP,
  callId: "call_1",
  postId: "post_1",
  teamSlug: "eng",
  title: "Pricing with Northwind",
  timelineOriginMs: 1_790_000_000_000,
};

const extensions = getBaseExtensions({ type: "posts" });

const rootsOf = (html: string) =>
  Array.from(new DOMParser().parseFromString(html, "text/html").body.children);

const quoteOf = (clip: CallClip) => Option.getOrThrow(callClipQuoteNode({ clip, identity }));

const pasted = (html: string): JSONContent => generateJSON(html, extensions);

describe("callClipsHtml", () => {
  it("writes a quote root that pastes as the quote the clip stands for", () => {
    for (const clip of [transcript, chat, summary]) {
      const html = callClipsHtml({ clips: [clip], identity });
      const [root] = rootsOf(html);

      expect(root instanceof HTMLElement && root.matches(QUOTE_CLIPBOARD_SELECTOR)).toBe(true);
      expect(root instanceof HTMLElement && isQuoteClipboardHtml(root)).toBe(true);
      expect(decodeCallClip(root?.getAttribute(CALL_CLIP_ATTRIBUTE) ?? "")).toStrictEqual(
        Option.some(clip),
      );
      expect(pasted(html)).toEqual({ type: "doc", content: [quoteOf(clip)] });
    }
  });

  it("dates a transcript quote from the call's timeline", () => {
    const [quote] = pasted(callClipsHtml({ clips: [transcript], identity })).content ?? [];

    expect(quote?.attrs?.source).toMatchObject({ kind: "call", spokenAt: 1_790_000_872_000 });
  });

  it("writes one sibling quote per clip, in order", () => {
    const html = callClipsHtml({ clips: [transcript, summary], identity });

    expect(rootsOf(html)).toHaveLength(2);
    expect(pasted(html)).toEqual({
      type: "doc",
      content: [quoteOf(transcript), quoteOf(summary)],
    });
  });

  it("falls back to a quote and a link for text with no target or an unknown call", () => {
    const html = callClipsHtml({ clips: [plain, summary], identity: null });
    const roots = rootsOf(html);

    expect(roots).toHaveLength(2);
    expect(roots.some((root) => root.matches(QUOTE_CLIPBOARD_SELECTOR))).toBe(false);
    expect(callClipsHtml({ clips: [plain], identity })).toBe(callClipHtml(plain));
    expect(html).toBe(`${callClipHtml(plain)}${callClipHtml(summary)}`);
  });
});

describe("callClipHtml", () => {
  it("marks the clip for Reintersect composers and reads as a quote and a link elsewhere", () => {
    const html = callClipHtml({ ...plain, title: `Pricing <"Northwind"> & co` });

    expect(html.startsWith('<div data-rei-content="1" data-rei-call-clip="{')).toBe(true);
    expect(html).toContain(
      "<blockquote><p>Northwind quoted $18 per seat.</p><p>They want SOC 2 first.</p></blockquote>",
    );
    expect(html).toContain(
      `<p><a href="${RECAP}">Pricing &lt;&quot;Northwind&quot;&gt; &amp; co</a></p>`,
    );
    expect(html).not.toContain('"source"');
  });
});
