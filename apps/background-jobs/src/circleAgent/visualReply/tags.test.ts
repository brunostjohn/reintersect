import { describe, expect, it } from "@effect/vitest";
import { Array, Option } from "effect";
import { quotedSegmentsOf } from "./quotes.ts";
import {
  blockTagNameOf,
  pairedChildren,
  parseTagAttrs,
  scanVisualTags,
  selfClosingChildren,
  tagNumber,
} from "./tags.ts";

describe("scanVisualTags", () => {
  it("finds self-closing cards and quotes and paired block tags in order", () => {
    const markdown = [
      "Shipped on time.",
      '<Card href="https://app.reintersect.com/circles/acme/conversation/post_1" />',
      '<Quote call="call_1" segment="s3" />',
      '<Stats summary="Two numbers"><Stat label="Open" value={14} /></Stats>',
    ].join("\n");

    const tags = scanVisualTags(markdown);

    expect(Array.map(tags, ({ name }) => name)).toEqual(["Card", "Quote", "Stats"]);
    expect(tags[0]?.attrs.href).toBe(
      "https://app.reintersect.com/circles/acme/conversation/post_1",
    );
    expect(tags[2]?.inner).toBe('<Stat label="Open" value={14} />');
    expect(markdown.slice(tags[1]?.index, (tags[1]?.index ?? 0) + (tags[1]?.length ?? 0))).toBe(
      '<Quote call="call_1" segment="s3" />',
    );
  });

  it("ignores tags inside fenced code", () => {
    const tags = scanVisualTags('Example:\n```\n<Card href="https://example.com" />\n```');

    expect(tags).toEqual([]);
  });

  it("swallows model text inside a quote so only stored words show", () => {
    const tags = scanVisualTags('Theo said <Quote call="c1" segment="s1">made up words</Quote>.');

    expect(tags).toHaveLength(1);
    expect(tags[0]?.inner).toBe("");
    expect(tags[0]?.length).toBe('<Quote call="c1" segment="s1">made up words</Quote>'.length);
  });

  it("reads a self-closing block tag as an empty block", () => {
    const [tag] = scanVisualTags('<Stats summary="Nothing yet" />');

    expect(tag?.name).toBe("Stats");
    expect(tag?.inner).toBe("");
    expect(Option.getOrNull(Option.flatMap(Option.fromNullable(tag), blockTagNameOf))).toBe(
      "Stats",
    );
  });
});

describe("parseTagAttrs", () => {
  it("reads quoted, braced and escaped attribute values", () => {
    expect(
      parseTagAttrs(` label="Errors &amp; warnings" value={42} unit='ms' note={"braced"}`),
    ).toEqual({ label: "Errors & warnings", value: "42", unit: "ms", note: "braced" });
  });

  it("parses numbers from braces or quotes and rejects the rest", () => {
    const attrs = parseTagAttrs(' a={3.5} b="-2" c="+7" d="12k" e={NaN}');

    expect(Option.getOrNull(tagNumber(attrs, "a"))).toBe(3.5);
    expect(Option.getOrNull(tagNumber(attrs, "b"))).toBe(-2);
    expect(Option.getOrNull(tagNumber(attrs, "c"))).toBe(7);
    expect(Option.isNone(tagNumber(attrs, "d"))).toBe(true);
    expect(Option.isNone(tagNumber(attrs, "e"))).toBe(true);
  });
});

describe("children", () => {
  it("reads paired and self-closing children", () => {
    const inner =
      '<Series name="Errors"><Point label="09:00" value={3} /><Point label="10:00" value={40}/></Series>';
    const [series] = pairedChildren(inner, "Series");

    expect(series?.attrs).toEqual({ name: "Errors" });
    expect(
      Array.map(selfClosingChildren(series?.inner ?? "", "Point"), ({ attrs }) => attrs),
    ).toEqual([
      { label: "09:00", value: "3" },
      { label: "10:00", value: "40" },
    ]);
  });
});

describe("quotedSegmentsOf", () => {
  it.each([
    [{ segment: "s12" }, { fromSeq: 12, toSeq: 12 }],
    [{ segment: "12" }, { fromSeq: 12, toSeq: 12 }],
    [{ segments: "s3-s5" }, { fromSeq: 3, toSeq: 5 }],
    [{ segments: "3 - 5" }, { fromSeq: 3, toSeq: 5 }],
    [{ segments: "s7" }, { fromSeq: 7, toSeq: 7 }],
  ])("reads %o", (attrs, range) => {
    expect(Option.getOrNull(quotedSegmentsOf(attrs))).toEqual(range);
  });

  it.each([[{ segments: "s5-s3" }], [{ segments: "s0-s61" }], [{ segment: "first" }], [{}]])(
    "rejects %o",
    (attrs) => {
      expect(Option.isNone(quotedSegmentsOf(attrs))).toBe(true);
    },
  );
});
