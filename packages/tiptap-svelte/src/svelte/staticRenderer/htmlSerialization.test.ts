import { describe, expect, it } from "vitest";
import {
  escapeHtml,
  normalizeHTMLAttributes,
  serializeAttributes,
  serializeAttributeValue,
} from "./htmlSerialization";

describe("htmlSerialization", () => {
  describe("escapeHtml", () => {
    it("escapes text node unsafe characters", () => {
      expect(escapeHtml("a & <b>")).toBe("a &amp; &lt;b&gt;");
    });

    it("does not escape quotes in text nodes", () => {
      expect(escapeHtml('say "hello"')).toBe('say "hello"');
    });
  });

  describe("normalizeHTMLAttributes", () => {
    it("omits internal key attributes", () => {
      expect(normalizeHTMLAttributes({ class: "label", key: "internal" })).toStrictEqual({
        class: "label",
      });
    });

    it("preserves style strings as CSS strings", () => {
      expect(normalizeHTMLAttributes({ style: "font-size: 12px" })).toStrictEqual({
        style: "font-size: 12px",
      });
    });

    it("preserves non-style attributes", () => {
      expect(normalizeHTMLAttributes({ href: "/post", title: "Post" })).toStrictEqual({
        href: "/post",
        title: "Post",
      });
    });

    it("returns an empty object for missing attrs", () => {
      expect(normalizeHTMLAttributes()).toStrictEqual({});
    });
  });

  describe("serializeAttributeValue", () => {
    it("escapes attribute-unsafe characters", () => {
      expect(serializeAttributeValue('a & "b" <c>')).toBe("a &amp; &quot;b&quot; &lt;c&gt;");
    });

    it("serializes style objects to CSS strings and omits empty values", () => {
      expect(
        serializeAttributeValue({
          backgroundColor: "red",
          empty: "",
          fontSize: "12px",
        }),
      ).toBe("background-color: red; font-size: 12px");
    });
  });

  describe("serializeAttributes", () => {
    it("serializes escaped attribute key-value pairs", () => {
      expect(serializeAttributes({ href: "/x?y=1&z=2", title: 'say "hi"' })).toBe(
        'href="/x?y=1&amp;z=2" title="say &quot;hi&quot;"',
      );
    });

    it("skips empty boolean and nullish attributes", () => {
      expect(serializeAttributes({ disabled: false, hidden: true, title: null })).toBe("hidden");
    });
  });
});
