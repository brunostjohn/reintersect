import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import BlockUiStoryHarness from "#svelte/nodes/blockUi/frame/BlockUiStoryHarness.svelte";
import {
  BOLD,
  block,
  CODE,
  line,
  link,
  text,
  uiText,
} from "#svelte/nodes/blockUi/frame/storyTree.ts";

const htmlOf = (tree: unknown) =>
  render(BlockUiStoryHarness, { props: { tree } }).body.replace(/<!--[^>]*-->/gu, "");

const textOf = (attrs: Record<string, unknown>) => {
  const html = htmlOf(block("Text", line("Body", attrs)));

  const start = html.indexOf('data-type="uiText"');

  return html.slice(start, html.indexOf("</div>", start));
};

const classesOf = (html: string) => html.match(/class="([^"]*)"/u)?.[1]?.split(" ") ?? [];

describe("Text", () => {
  it("sets body text in the body role and never clamps it by default", () => {
    const html = textOf({});

    expect(classesOf(html)).toEqual(expect.arrayContaining(["text-sm", "leading-[21px]"]));
    expect(html).not.toContain("data-block-label");
  });

  it("dims muted text with the neutral ink", () => {
    expect(classesOf(textOf({ muted: true }))).toContain("text-tone-neutral");
  });

  it("clamps to maxLines through the body label so Show more can reveal the rest", () => {
    const html = textOf({ maxLines: 2 });

    expect(html).toContain('data-block-label="body"');
    expect(html).toContain("--block-ui-lines: 2");
  });

  it("ignores the removed tone and size knobs and values outside the catalog", () => {
    const html = textOf({ tone: "danger", size: "sm", maxLines: 9 });

    expect(html).not.toContain("text-destructive");
    expect(html).not.toContain("data-block-label");
  });

  it("renders inline marks as escaped markup", () => {
    const html = htmlOf(
      block(
        "Text",
        uiText(
          undefined,
          text("<b>raw</b> "),
          text("failed", [BOLD]),
          text(" on "),
          text("main", [CODE]),
          text(" "),
          text("runbook", [link("https://docs.example.com/runbook")]),
        ),
      ),
    );

    expect(html).toContain("&lt;b&gt;raw&lt;/b&gt;");
    expect(html).toContain("<strong>failed</strong>");
    expect(html).toContain("<code>main</code>");
    expect(html).toMatch(/<a [^>]*href="https:\/\/docs\.example\.com\/runbook"[^>]*>runbook<\/a>/u);
  });
});
