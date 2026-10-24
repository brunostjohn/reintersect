import type { BlockUiFrameHost } from "#svelte/nodes/blockUi/frame/types.ts";
import { m } from "@reintersect/copy/messages";
import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import BlockUiStoryHarness from "#svelte/nodes/blockUi/frame/BlockUiStoryHarness.svelte";
import {
  actions,
  block,
  divider,
  footer,
  header,
  line,
  node,
  STORY_APP_ICON_URL,
  section,
  text,
} from "#svelte/nodes/blockUi/frame/storyTree.ts";

const TREE = block(
  "Standup notes saved",
  header({ title: [text("Standup notes")] }),
  line("Saved to the team space."),
  footer(line("Synced just now")),
);

const htmlOf = (host: BlockUiFrameHost, tree: unknown = TREE) =>
  render(BlockUiStoryHarness, { props: { tree, host } }).body.replace(/<!--[^>]*-->/gu, "");

const footerOf = (html: string) => html.slice(html.indexOf("<footer"), html.indexOf("</footer>"));

const spacesOf = (html: string) =>
  Array.from(
    html
      .replace(/(<section[^>]*>)[\s\S]*?<\/section>/gu, "$1</section>")
      .matchAll(/data-space="(\w+)" data-flow-type="(\w+)"/gu),
    ([, space, type]) => `${type}:${space}`,
  );

describe("Block frame", () => {
  it("labels the article with the summary and draws the surface", () => {
    const html = htmlOf({ attribution: { name: "Acme Deploys" } });

    expect(html).toMatch(
      /<article data-type="uiBlock" data-anchor-skip="" data-live="true" aria-label="Standup notes saved"/u,
    );
    expect(html).toContain("rounded-xl");
    expect(html).toContain("notiptap-subtree");
    expect(html).toContain("[&amp;_a:not([class])]:text-tone-info");
  });

  it("lays out header, body, action zone and footer in that order with role spacing", () => {
    const html = htmlOf(
      {},
      block(
        "Deploy",
        header({ title: [text("web v2.4.0")] }),
        line("Promoted after a clean canary."),
        node("uiMetaList", undefined, [node("uiMetaItem", undefined, [text("iad1")])]),
        section({ title: "History" }, line("Built in 4 minutes.")),
        line("Error rate held."),
        actions("Open deploy"),
        footer(line("Synced just now")),
      ),
    );

    expect(spacesOf(html)).toStrictEqual([
      "uiHeader:none",
      "uiText:flow",
      "uiMetaList:tight",
      "uiSection:group",
      "uiText:group",
      "uiActions:group",
    ]);
    expect(html.indexOf("web v2.4.0")).toBeLessThan(html.indexOf("Promoted after"));
    expect(html.indexOf("Error rate held.")).toBeLessThan(html.indexOf("Open deploy"));
    expect(html.indexOf("Open deploy")).toBeLessThan(html.indexOf("<footer"));
    expect(footerOf(html)).toContain("Synced just now");
  });

  it("leaves no zone gap when static mode hides every button in it", () => {
    const html = htmlOf(
      {},
      block(
        "Approval",
        line("Promote canary to production?"),
        node("uiActions", undefined, [
          node("uiButton", { buttonType: "action", label: "Promote", action: { ref: "a1" } }),
        ]),
      ),
    );

    expect(spacesOf(html)).toStrictEqual(["uiText:none"]);
    expect(html).not.toContain("Promote</");
  });

  it("keeps the group gap at least twice the flow gap", () => {
    const html = htmlOf({}, block("Spacing", line("One"), line("Two"), section({}, line("Three"))));

    expect(html).toMatch(/class="min-w-0 empty:hidden mt-3" data-space="flow"/u);
    expect(html).toMatch(/class="min-w-0 empty:hidden mt-6" data-space="group"/u);
  });

  it("drops dividers at the edges and next to each other", () => {
    const html = htmlOf(
      {},
      block("Rules", divider(), line("Above"), divider(), divider(), line("Below"), divider()),
    );

    expect(html.match(/<hr data-type="uiDivider"/gu)).toHaveLength(1);
    expect(spacesOf(html)).toStrictEqual(["uiText:none", "uiDivider:flow", "uiText:flow"]);
  });

  it("shows the app icon and name after the author footer", () => {
    const region = footerOf(
      htmlOf({ attribution: { name: "Acme Deploys", iconUrl: STORY_APP_ICON_URL } }),
    );

    expect(region.indexOf("Synced just now")).toBeLessThan(region.indexOf("via Acme Deploys"));
    expect(region).toContain('<img src="data:image/svg+xml');
    expect(region).not.toContain("lucide-blocks");
  });

  it("uses a generic mark when the app has no icon and links the attribution when asked", () => {
    const region = footerOf(
      htmlOf({ attribution: { name: "Fieldnotes", href: "/settings/integrations/fieldnotes" } }),
    );

    expect(region).toContain("lucide-blocks");
    expect(region).toMatch(
      /<a href="\/settings\/integrations\/fieldnotes"[^>]*data-block-attribution/u,
    );
    const link = region.slice(region.indexOf("<a href="), region.indexOf("</a>"));

    expect(link).toMatch(/data-block-label="meta"[^>]*>via Fieldnotes</u);
    expect(link).not.toContain("--block-ui-lines");
    expect(link).not.toMatch(/<a [^>]*\stitle=/u);
  });

  it("clamps an unlinked attribution through the meta label", () => {
    const region = footerOf(htmlOf({ attribution: { name: "Fieldnotes" } }));

    expect(region).toMatch(/data-block-label="meta"[^>]*>via Fieldnotes</u);
    expect(region).toContain("--block-ui-lines: 2");
  });

  it("still names the source when the host gives no attribution", () => {
    expect(footerOf(htmlOf({}))).toContain("via an app");
  });

  it("drops the surface and the attribution in bare mode but keeps the author footer", () => {
    const html = htmlOf({ attribution: { name: "Acme Deploys" }, bare: true });

    expect(html).not.toContain("rounded-xl");
    expect(html).not.toContain("via Acme Deploys");
    expect(footerOf(html)).toContain("Synced just now");
    expect(htmlOf({ bare: true }, block("No footer", line("Body")))).not.toContain("<footer");
  });

  it("drops the attribution and the empty footer for the system app's blocks", () => {
    const html = htmlOf(
      { attribution: { name: "Reintersect", system: true } },
      block("Agent chart", line("Body")),
    );

    expect(html).toContain("rounded-xl");
    expect(html).not.toContain("<footer");
    expect(html).not.toContain("data-block-attribution");
    expect(html).not.toContain("via Reintersect");
  });

  it("keeps the author footer and an inactive notice without the system app's attribution", () => {
    const system = { attribution: { name: "Reintersect", system: true } };
    const authored = footerOf(htmlOf(system));
    const retired = footerOf(
      htmlOf({ ...system, inactive: "retired" }, block("Agent chart", line("Body"))),
    );

    expect(authored).toContain("Synced just now");
    expect(authored).not.toContain("data-block-attribution");
    expect(retired).toContain(m.integration_blocks_frame_app_retired({ app: "Reintersect" }));
    expect(retired).not.toContain("data-block-attribution");
  });

  it("keeps a footer that is not last in the body", () => {
    const html = htmlOf({}, block("Misplaced footer", footer(line("Early footer")), line("Body")));

    expect(html.indexOf("Early footer")).toBeLessThan(html.indexOf("<footer"));
  });

  it("keeps child wrappers aligned when a node is unsupported", () => {
    const html = htmlOf({}, block("Unknown", line("First"), node("uiSpacer"), line("Second")));

    expect(spacesOf(html)).toStrictEqual(["uiText:none", "uiText:flow"]);
    expect(html).toContain("Second");
  });
});
