import { describe, expect, it } from "vitest";
import { block, line, node, text } from "./__fixtures__";
import { blockUiIssueText, blockUiPathText } from "./issueText.ts";

const nested = block(
  node("uiSection", { title: "Outer" }, [node("uiSection", { title: "Inner" }, [line("Deep")])]),
);

describe("blockUiIssueText", () => {
  it("names the component an author wrote and keeps the raw path as a detail", () => {
    expect(
      blockUiIssueText(nested, {
        path: ["content", 0, "content", 0],
        message: "<Section> can't hold <Section> here",
      }),
    ).toBe(
      "<Section> can't hold <Section> here (in the second <Section>, at content[0].content[0])",
    );
  });

  it("names the only component of a kind without an ordinal", () => {
    const item = block(
      node("uiItemList", undefined, [
        node("uiItem", { href: "https://example.com" }, [
          node("uiItemTitle", undefined, [text("Title")]),
        ]),
      ]),
    );

    expect(
      blockUiIssueText(item, {
        path: ["content", 0, "content", 0, "content", 0],
        message: "Labels need visible text",
      }),
    ).toBe("Labels need visible text (in the <Item>, at content[0].content[0].content[0])");
  });

  it("leaves block-wide issues as the message alone", () => {
    expect(
      blockUiIssueText(nested, { path: [], message: "Blocks can have at most 250 nodes" }),
    ).toBe("Blocks can have at most 250 nodes");
  });

  it("writes paths with indexes and attribute names", () => {
    expect(blockUiPathText(["content", 2, "attrs", "rows", 0, "cells", "rate"])).toBe(
      "content[2].attrs.rows[0].cells.rate",
    );
  });
});
