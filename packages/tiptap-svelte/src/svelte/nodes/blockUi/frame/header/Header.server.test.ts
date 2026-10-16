import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import BlockUiStoryHarness from "#svelte/nodes/blockUi/frame/BlockUiStoryHarness.svelte";
import {
  badge,
  block,
  header,
  icon,
  line,
  person,
  status,
  text,
  time,
} from "#svelte/nodes/blockUi/frame/storyTree.ts";

const htmlOf = (tree: unknown) =>
  render(BlockUiStoryHarness, { props: { tree } }).body.replace(/<!--[^>]*-->/gu, "");

const headerOf = (html: string) =>
  html.slice(html.indexOf("<header"), html.indexOf("</header>") + "</header>".length);

const leadingOf = (html: string) =>
  html.slice(
    html.indexOf('data-type="uiHeaderLeading"'),
    html.indexOf('data-type="uiHeaderTitle"'),
  );

describe("Header", () => {
  it("renders a plain title as the block heading without a link", () => {
    const html = headerOf(htmlOf(block("Summary", header({ title: [text("Access review")] }))));

    expect(html).toMatch(
      /<h3 data-type="uiHeaderTitle"[^>]*>[\s\S]*?data-block-label="title"[^>]*>Access review<\/span><\/h3>/u,
    );
    expect(html).not.toContain("<a ");
    expect(html).not.toContain("uiHeaderLeading");
    expect(html).not.toContain("uiHeaderTrailing");
  });

  it("stretches one named link over the whole header and lets every part fall through to it", () => {
    const html = headerOf(
      htmlOf(
        block(
          "Summary",
          header({
            title: [text("Review tab #1944")],
            href: "https://code.example.com/acme/app/pull/1944",
            leading: [icon("git-pull-request")],
            trailing: [time("2026-10-04T09:12:00Z", "date")],
          }),
          line("Body"),
        ),
      ),
    );

    expect(html).toMatch(
      /<a href="https:\/\/code\.example\.com\/acme\/app\/pull\/1944" target="_blank" rel="noopener noreferrer" aria-label="Review tab #1944"[^>]*data-header-link/u,
    );
    expect(html).toContain("[&amp;>:not([data-header-link])]:pointer-events-none");
    expect(html).toContain('data-type="uiHeaderLeading"');
    expect(html).toContain("lucide-git-pull-request");
    expect(html).toContain('data-type="uiHeaderTrailing"');
    expect(html).toContain('datetime="2026-10-04T09:12:00Z"');
  });

  it("does not link a header whose title has no text", () => {
    const html = headerOf(
      htmlOf(
        block(
          "Summary",
          header({ title: [icon("rocket")], href: "https://deploys.example.com/42" }),
        ),
      ),
    );

    expect(html).not.toContain("data-header-link");
  });

  it("draws a person in the leading slot as an avatar that still speaks its name", () => {
    const leading = leadingOf(
      htmlOf(
        block("Summary", header({ title: [text("Review")], leading: [person("Grace Hopper")] })),
      ),
    );

    expect(leading).toContain("w-5");
    expect(leading).toContain('data-type="uiPerson"');
    expect(leading).toContain('<span class="sr-only">Grace Hopper</span>');
    expect(leading).not.toContain("data-block-label");
  });

  it("draws a status in the leading slot as a glyph that still speaks its state", () => {
    const leading = leadingOf(
      htmlOf(
        block(
          "Summary",
          header({ title: [text("Deploy")], leading: [status("failure", "Build broke")] }),
        ),
      ),
    );

    expect(leading).toContain('data-block-glyph="circle-x"');
    expect(leading).toContain("text-tone-danger");
    expect(leading).toContain('<span class="sr-only">Build broke, Failed</span>');
    expect(leading).not.toContain("data-block-label");
  });

  it("keeps a toned trailing badge as a chip capped beside the title", () => {
    const html = headerOf(
      htmlOf(
        block(
          "Summary",
          header({
            title: [text("Checkout latency")],
            trailing: [badge({ label: "Degraded", tone: "warning" })],
          }),
        ),
      ),
    );

    expect(html).toContain("max-w-[40%]");
    expect(html).toMatch(/data-type="uiBadge" data-tone="warning"/u);
  });

  it("never clamps anything inside a linked header", () => {
    const html = headerOf(
      htmlOf(
        block(
          "Summary",
          header({
            title: [text("A linked title that wraps fully instead of clamping")],
            href: "https://deploys.example.com/42",
            trailing: [badge({ label: "Degraded", tone: "warning" })],
          }),
        ),
      ),
    );

    expect(html).toMatch(/data-block-label="title"/u);
    expect(html).not.toContain("--block-ui-lines");
    expect(html).not.toContain("[-webkit-line-clamp");
    expect(html).not.toMatch(/<a [^>]*\stitle=/u);
  });

  it("still clamps an unlinked title", () => {
    expect(headerOf(htmlOf(block("Summary", header({ title: [text("Plain")] }))))).toContain(
      "--block-ui-lines: 2",
    );
  });
});
