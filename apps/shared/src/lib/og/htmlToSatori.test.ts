import { describe, expect, it } from "vitest";
import { htmlToSatori } from "./htmlToSatori";

const styleOf = (style: string) => htmlToSatori(`<div style="${style}">Text</div>`).props.style;

describe("htmlToSatori styles", () => {
  it("camel-cases properties and turns unitless numbers into numbers", () => {
    expect(styleOf("display: block; font-size: 60px; font-weight: 600; line-clamp: 2;")).toEqual({
      display: "block",
      fontSize: "60px",
      fontWeight: 600,
      lineClamp: 2,
    });
  });

  it("keeps vendor prefixes in React style", () => {
    expect(styleOf("-webkit-line-clamp: 3; -ms-flex: 1")).toEqual({
      WebkitLineClamp: 3,
      msFlex: 1,
    });
  });

  it("does not split data URIs and drops custom properties", () => {
    expect(
      styleOf(
        "background-image: url(data:image/svg+xml;base64,PHN2Zz4=); --gap: 4px; line-height: 1.08",
      ),
    ).toEqual({ backgroundImage: "url(data:image/svg+xml;base64,PHN2Zz4=)", lineHeight: 1.08 });
  });
});

describe("htmlToSatori", () => {
  it("builds a satori element tree from Svelte server output", () => {
    const html =
      '<div class="card" style="display: flex; gap: 8px"><!--[--><span>Pricing &amp; plans</span> <!----><span>42 min</span><!--]--></div>';

    expect(htmlToSatori(html)).toEqual({
      type: "div",
      key: null,
      props: {
        style: { display: "flex", gap: "8px" },
        children: [
          { type: "span", key: null, props: { children: "Pricing & plans" } },
          { type: "span", key: null, props: { children: "42 min" } },
        ],
      },
    });
  });

  it("keeps SVG attribute casing so viewBox survives", () => {
    const tree = htmlToSatori(
      '<svg width="24" height="24" viewBox="0 0 24 24" stroke-width="2"><path d="m16 16 6-6"></path></svg>',
    );

    expect(tree).toEqual({
      type: "svg",
      key: null,
      props: {
        width: "24",
        height: "24",
        viewBox: "0 0 24 24",
        "stroke-width": "2",
        children: { type: "path", key: null, props: { d: "m16 16 6-6" } },
      },
    });
  });

  it("keeps top-level text beside elements and drops blank text", () => {
    expect(htmlToSatori("  <!--[-->Pricing review <b>now</b>\n  ")).toEqual({
      type: "div",
      key: null,
      props: {
        style: { display: "flex" },
        children: ["Pricing review ", { type: "b", key: null, props: { children: "now" } }],
      },
    });
  });

  it("wraps several root nodes in a flex container", () => {
    expect(htmlToSatori("<p>One</p><p>Two</p>")).toEqual({
      type: "div",
      key: null,
      props: {
        style: { display: "flex" },
        children: [
          { type: "p", key: null, props: { children: "One" } },
          { type: "p", key: null, props: { children: "Two" } },
        ],
      },
    });
  });
});
