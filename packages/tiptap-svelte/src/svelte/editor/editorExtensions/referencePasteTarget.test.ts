// @vitest-environment jsdom

import { parseReintersectReferenceUrl } from "@reintersect/effect/schema/externalReferences";
import { describe, expect, it } from "vitest";
import { parseReferencePaste } from "./referencePasteTarget";

const WEB_URL = "https://example.com/articles/links";
const YOUTUBE_URL = "https://youtu.be/aqz-KE-bpKQ?t=42";
const SPOTIFY_URL = "https://open.spotify.com/track/69kOkLUCkxIZYexIgSG8rq";
const LINEAR_URL = "https://linear.app/acme/issue/REI-123";
const CONVERSATION_URL = "https://app.reintersect.com/circles/product/conversation/post-1";
const PERSON_URL = "https://app.reintersect.com/people/person-1";
const SHARE_URL = "https://notes.granola.ai/t/3f0a8b6e-2c91-4d55-9a17-6b2e5d3c8f40";
const RECAP_URL =
  "https://app.reintersect.com/circles/product/conversation/post-1/call/call-1/summary";
const RECAP_SHARE_URL =
  "https://shared.reintersect.com/call/N01MfVlgN4haVNtZwBffueq9_ERHNfz5iSJj7NRlVU6";
const PUBLIC_TOKEN = "N01MfVlgN4haVNtZwBffueq9_ERHNfz5iSJj7NRlVU6";
const PUBLIC_POST_URL = `https://shared.reintersect.com/post/${PUBLIC_TOKEN}`;

const pasteOf = (text: string, html = "") => {
  const event = new Event("paste", { cancelable: true });
  Object.defineProperty(event, "clipboardData", {
    value: {
      getData: (type: string) => {
        if (type === "text/plain") return text;
        return type === "text/html" ? html : "";
      },
    },
  });
  return event as ClipboardEvent;
};

const options = {
  appOrigins: [],
  parseAppUrl: (url: URL) => parseReintersectReferenceUrl(url.href),
};

describe("parseReferencePaste", () => {
  it("accepts a single trimmed web URL", () => {
    expect(parseReferencePaste(pasteOf(`  ${WEB_URL}\n`), options)).toMatchObject({
      href: WEB_URL,
      attrs: { provider: "web", url: WEB_URL, title: null },
      target: { provider: "web" },
    });
  });

  it("marks a plain web URL as not embeddable", () => {
    expect(parseReferencePaste(pasteOf(WEB_URL), options)).toMatchObject({ embed: false });
  });

  it.each([YOUTUBE_URL, SPOTIFY_URL])("marks %s as an embeddable web link", (url) => {
    expect(parseReferencePaste(pasteOf(url), options)).toMatchObject({
      href: url,
      attrs: { provider: "web" },
      target: { provider: "web" },
      call: false,
      embed: true,
    });
  });

  it("never marks a connector URL as embeddable", () => {
    expect(parseReferencePaste(pasteOf(LINEAR_URL), options)).toMatchObject({ embed: false });
  });

  it("carries provider attrs for a Linear URL", () => {
    expect(parseReferencePaste(pasteOf(LINEAR_URL), options)).toMatchObject({
      attrs: { provider: "linear", identifier: "REI-123", url: LINEAR_URL },
      target: { provider: "linear", identifier: "REI-123" },
    });
  });

  it("leaves attrs unknown for a share link that needs a lookup", () => {
    expect(parseReferencePaste(pasteOf(SHARE_URL), options)).toMatchObject({
      href: SHARE_URL,
      attrs: undefined,
      target: { provider: "granola", kind: "share" },
    });
  });

  it("classifies a conversation URL through the app parser", () => {
    expect(parseReferencePaste(pasteOf(CONVERSATION_URL), options)).toMatchObject({
      attrs: { provider: "reintersect", identifier: "post:post-1" },
      target: { provider: "reintersect", kind: "post", identifier: "post-1" },
    });
  });

  it.each([
    "https://app.reintersect.com",
    "http://localhost:5173",
    "https://preview.reintersect.dev",
  ])("recognises a native chat message URL on %s without a custom parser", (origin) => {
    const url = `${origin}/circles/product#chat-message-1`;

    expect(
      parseReferencePaste(pasteOf(url), {
        appOrigins: ["https://preview.reintersect.dev"],
        parseAppUrl: undefined,
      }),
    ).toMatchObject({
      href: url,
      attrs: { provider: "reintersect", identifier: "message:message-1", url },
      target: { provider: "reintersect", kind: "message", identifier: "message-1", url },
      call: false,
      embed: false,
    });
  });

  it("keeps the moment a call recap link lands on", () => {
    expect(parseReferencePaste(pasteOf(`${RECAP_URL}?segment=12`), options)).toMatchObject({
      attrs: {
        provider: "reintersect",
        identifier: "call:call-1",
        url: `${RECAP_URL}?segment=12`,
      },
      target: { provider: "reintersect", kind: "call", identifier: "call-1" },
      call: true,
    });
  });

  it("leaves a recap share link to a lookup when the host can resolve one", () => {
    expect(
      parseReferencePaste(pasteOf(`${RECAP_SHARE_URL}?segment=3`), {
        ...options,
        shareOrigins: [],
      }),
    ).toStrictEqual({
      href: `${RECAP_SHARE_URL}?segment=3`,
      attrs: undefined,
      target: undefined,
      call: true,
      embed: false,
    });
  });

  it("leaves a recap share link a plain link when the host cannot resolve one", () => {
    expect(parseReferencePaste(pasteOf(RECAP_SHARE_URL), options)).toBeUndefined();
  });

  it("leaves a public post link to a lookup when the host can resolve one", () => {
    expect(
      parseReferencePaste(pasteOf(PUBLIC_POST_URL), { ...options, publicLinkOrigins: [] }),
    ).toStrictEqual({
      href: PUBLIC_POST_URL,
      attrs: undefined,
      target: undefined,
      call: false,
      embed: false,
    });
  });

  it("leaves a public link a plain link when the host cannot resolve one", () => {
    expect(parseReferencePaste(pasteOf(PUBLIC_POST_URL), options)).toBeUndefined();
  });

  it.each([
    ["a public chat message link", `https://shared.reintersect.com/message/${PUBLIC_TOKEN}`],
    ["a public link embed", `https://shared.reintersect.com/embed/post/${PUBLIC_TOKEN}`],
    ["a public link preview image", `${PUBLIC_POST_URL}/og.png`],
  ])("leaves %s a plain link", (_case, url) => {
    expect(
      parseReferencePaste(pasteOf(url), { ...options, publicLinkOrigins: [] }),
    ).toBeUndefined();
  });

  it("leaves a person URL to the mention paste", () => {
    expect(parseReferencePaste(pasteOf(PERSON_URL), options)).toBeUndefined();
  });

  it("defers every app URL when the app parser declines it", () => {
    const declining = { ...options, parseAppUrl: () => undefined };

    expect(parseReferencePaste(pasteOf(CONVERSATION_URL), declining)).toBeUndefined();
  });

  it.each([
    ["surrounding words", `read ${WEB_URL}`],
    ["two addresses", `${WEB_URL} ${LINEAR_URL}`],
    ["a line break", `${WEB_URL}\n${LINEAR_URL}`],
    ["a non-web protocol", "mailto:ada@example.com"],
    ["plain words", "hello"],
    ["nothing", ""],
  ])("ignores %s", (_case, text) => {
    expect(parseReferencePaste(pasteOf(text), options)).toBeUndefined();
  });

  it("accepts HTML holding one anchor whose text is the address", () => {
    const html = `<meta charset="utf-8"><a href="${WEB_URL}">${WEB_URL}</a>`;

    expect(parseReferencePaste(pasteOf(WEB_URL, html), options)).toMatchObject({ href: WEB_URL });
  });

  it.each([
    ["an anchor with a title", `<a href="${WEB_URL}">How links work</a>`],
    ["two anchors", `<a href="${WEB_URL}">${WEB_URL}</a><a href="${LINEAR_URL}">x</a>`],
    ["extra text", `<p>See <a href="${WEB_URL}">${WEB_URL}</a></p>`],
    [
      "a copied reference chip",
      `<span data-type="externalReference" data-url="${WEB_URL}">${WEB_URL}</span>`,
    ],
    [
      "a copied reference block",
      `<div data-type="referenceBlock" data-url="${WEB_URL}"><a href="${WEB_URL}">${WEB_URL}</a></div>`,
    ],
  ])("ignores HTML with %s", (_case, html) => {
    expect(parseReferencePaste(pasteOf(WEB_URL, html), options)).toBeUndefined();
  });
});
