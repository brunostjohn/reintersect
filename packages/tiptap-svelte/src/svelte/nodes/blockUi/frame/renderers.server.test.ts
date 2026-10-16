import type { BlockUiFrameHost } from "./types.ts";
import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import BlockUiStoryHarness from "./BlockUiStoryHarness.svelte";
import {
  block,
  footer,
  header,
  icon,
  line,
  link,
  node,
  paragraph,
  STORY_HOST,
  section,
  text,
  time,
} from "./storyTree.ts";

interface RenderOptions {
  readonly host?: BlockUiFrameHost;
  readonly hydrationGate?: boolean;
}

const renderTree = (
  tree: unknown,
  { host = STORY_HOST, hydrationGate = false }: RenderOptions = {},
) =>
  render(BlockUiStoryHarness, { props: { tree, host, hydrationGate } }).body.replace(
    /<!--[^>]*-->/gu,
    "",
  );

const DEPLOY = block(
  "Deploy of web v2.4.0 to production finished",
  header({
    title: [text("web v2.4.0 to production")],
    href: "https://deploys.example.com/web/42",
    leading: [icon("rocket")],
    trailing: [time("2026-10-04T09:12:00Z", "time")],
  }),
  line("Promoted after a clean canary."),
  section({ handle: "s:history", title: "History", collapsed: true }, line("Built in 4 minutes.")),
  section({ title: "Notes" }, line("Visible group.")),
  footer(line("Synced just now", { muted: true })),
);

describe("block UI frame, layout and text renderers on the server", () => {
  it("renders the block frame with its summary, header link and attribution after the footer", () => {
    const html = renderTree(DEPLOY);

    expect(html).toContain('aria-label="Deploy of web v2.4.0 to production finished"');
    expect(html).toContain('href="https://deploys.example.com/web/42"');
    expect(html).toContain('aria-label="web v2.4.0 to production"');
    expect(html).toMatch(
      /<footer[^>]*>[\s\S]*Synced just now[\s\S]*via Acme Deploys[\s\S]*<\/footer>/u,
    );
    expect(html.indexOf("Promoted after a clean canary.")).toBeLessThan(html.indexOf("<footer"));
  });

  it("renders collapsed sections closed and plain titled sections as groups", () => {
    const html = renderTree(DEPLOY);

    expect(html).toMatch(/<details[^>]*id="[^"]+-history"(?![^>]*\sopen)[^>]*>/u);
    expect(html).toMatch(/<h4[^>]*data-section-title[^>]*>[\s\S]*?History[\s\S]*?<\/h4>/u);
    expect(html.match(/<details/gu)).toHaveLength(1);
    expect(html).toMatch(/<h4[^>]*>[\s\S]*?Notes[\s\S]*?<\/h4>/u);
    expect(html).toContain("Visible group.");
  });

  it("falls back to defaults when attributes are invalid instead of throwing", () => {
    const html = renderTree({
      type: "uiBlock",
      attrs: { catalog: 1, summary: "" },
      content: [
        node("uiStack", undefined, [line("Still here", { muted: "very" })]),
        node("uiColumns", undefined, [node("uiColumn", undefined, [line("Column")])]),
        node("uiText", undefined, [node("uiTime", { datetime: "yesterday-ish" })]),
        node("uiSection", { handle: "nope", collapsed: "yes" }, [line("Section body")]),
      ],
    });

    expect(html).toContain("Still here");
    expect(html).toContain("Column");
    expect(html).toContain("Section body");
    expect(html).not.toContain("<time");
    expect(html).not.toContain("aria-label=");
  });

  it("labels the block with the header title when the summary is missing", () => {
    const html = renderTree({
      type: "uiBlock",
      attrs: { catalog: 1, summary: "   " },
      content: [header({ title: [text("Incident 4812")] }), line("Body")],
    });

    expect(html).toContain('aria-label="Incident 4812"');
  });

  it("names an unknown app and draws no surface in bare mode", () => {
    expect(renderTree(block("Summary", line("Body")), { host: {} })).toContain("via an app");

    const bare = renderTree(block("Summary", line("Body")), {
      host: { ...STORY_HOST, bare: true },
    });

    expect(bare).not.toContain("via Acme Deploys");
    expect(bare).not.toContain("rounded-xl");
  });

  it("renders stable UTC times before hydration and inline marks inside text", () => {
    const html = renderTree(
      block(
        "Summary",
        node("uiText", undefined, [
          text("Closes "),
          time("2026-10-10T17:00:00Z", "datetime"),
          text(" in "),
          text("staging", [{ type: "code" }]),
          text(" see "),
          text("runbook", [link("https://example.com/runbook")]),
        ]),
      ),
      { hydrationGate: true },
    );

    expect(html).toContain('datetime="2026-10-10T17:00:00Z"');
    expect(html).toContain(">Oct 10, 2026, 5:00 PM UTC</time>");
    expect(html).toContain('title="Saturday, October 10, 2026 at 5:00 PM UTC"');
    expect(html).toContain("<code>staging</code>");
    expect(html).toContain('href="https://example.com/runbook"');
  });

  it("derives heading levels from the host base", () => {
    const tree = block(
      "Levels",
      header({ title: [text("Incident 4812")] }),
      section({ title: "Timeline" }, line("Paged at 09:12.")),
      node("uiProse", undefined, [
        node("heading", { level: 1 }, [text("Root cause")]),
        paragraph(text("A config change.")),
      ]),
    );
    const base = renderTree(tree);
    const nested = renderTree(tree, { host: { ...STORY_HOST, headingBase: 2 } });

    expect(base).toMatch(/<h3 data-type="uiHeaderTitle"/u);
    expect(base).toMatch(/<h4[^>]*data-section-title/u);
    expect(base).toMatch(/<h5[^>]*data-prose-heading="1"/u);
    expect(nested).toMatch(/<h2 data-type="uiHeaderTitle"/u);
    expect(nested).toMatch(/<h4[^>]*data-prose-heading="1"/u);
  });
});
