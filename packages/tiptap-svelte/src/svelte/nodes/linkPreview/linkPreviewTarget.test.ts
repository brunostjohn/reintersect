// @vitest-environment jsdom

import { afterEach, describe, expect, it } from "vitest";
import { linkPreviewAttrs } from "./linkPreviewTarget.ts";

const APP_ORIGINS = ["https://app.reintersect.test"];

const anchorIn = (html: string) => {
  document.body.innerHTML = html;

  return document.querySelector<HTMLAnchorElement>("a[data-testid]") ?? document.createElement("a");
};

afterEach(() => document.body.replaceChildren());

describe("linkPreviewAttrs", () => {
  it("returns web attrs for a plain http(s) link", () => {
    const anchor = anchorIn(
      '<p><a data-testid="a" href="https://example.com/articles/links">x</a></p>',
    );

    expect(linkPreviewAttrs(anchor, APP_ORIGINS)).toMatchObject({
      provider: "web",
      url: "https://example.com/articles/links",
    });
  });

  it("returns provider attrs for a GitHub link", () => {
    const anchor = anchorIn(
      '<a data-testid="a" href="https://github.com/reintersect/app/pull/12">x</a>',
    );

    expect(linkPreviewAttrs(anchor, APP_ORIGINS)?.provider).toBe("github");
  });

  it.each([
    ["mailto", '<a data-testid="a" href="mailto:someone@example.com">x</a>'],
    ["no href", '<a data-testid="a">x</a>'],
    ["notiptap", '<a data-testid="a" class="notiptap" href="https://example.com/x">x</a>'],
    [
      "chip",
      '<span data-type="externalReference"><a data-testid="a" href="https://example.com/x">x</a></span>',
    ],
    [
      "block",
      '<div data-type="referenceBlock"><a data-testid="a" href="https://example.com/x">x</a></div>',
    ],
    ["mention", '<a data-testid="a" data-type="mention" href="https://example.com/x">x</a>'],
    [
      "quote source",
      '<blockquote data-quote=""><a data-testid="a" class="rei-quote-source" href="https://app.reintersect.test/circles/x/conversation/y">x</a></blockquote>',
    ],
    [
      "citation",
      '<span data-agent-citation><a data-testid="a" href="https://example.com/x">x</a></span>',
    ],
  ])("returns nothing for a %s anchor", (_name, html) => {
    expect(linkPreviewAttrs(anchorIn(html), APP_ORIGINS)).toBeUndefined();
  });
});
