import { describe, expect, it } from "vitest";
import { domOutputSpecToHTML } from "./domOutputSpecToHTML";

describe("domOutputSpecToHTML", () => {
  it("omits nullish attributes in nested elements without changing real text", () => {
    expect(
      domOutputSpecToHTML([
        "span",
        {},
        ["a", { href: "/post", title: null, target: undefined }, 0],
      ])("null"),
    ).toBe('<span><a href="/post">null</a></span>');
  });

  it("preserves empty alt text, numeric attributes, and escaped titles", () => {
    expect(
      domOutputSpecToHTML([
        "img",
        { src: "/image", alt: "", width: 0, title: 'A "quote" & more' },
      ])(),
    ).toBe('<img src="/image" alt="" width="0" title="A &quot;quote&quot; &amp; more"/>');
  });
});
