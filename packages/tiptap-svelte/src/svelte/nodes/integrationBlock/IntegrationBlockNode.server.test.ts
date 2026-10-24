import type { BlockUiDocument, BlockUiNode } from "@reintersect/tiptap/isomorphic/blockUi";
import type { ComponentProps } from "svelte";
import { m } from "@reintersect/copy/messages";
import { Array, Option } from "effect";
import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import { block, line, node, text } from "#svelte/nodes/blockUi/frame/storyTree.ts";
import { MENU } from "#svelte/nodes/blockUi/interactive/stories/storyActionTrees.ts";
import { RELEASE_GATE } from "#svelte/nodes/blockUi/interactive/stories/storyChoiceTrees.ts";
import { FORM, TABS } from "#svelte/nodes/blockUi/interactive/stories/storyInputTrees.ts";
import IntegrationBlockStoryHarness from "#svelte/nodes/integrationBlock/stories/IntegrationBlockStoryHarness.svelte";
import {
  CHECKLIST_ATTRS,
  CHECKLIST_SLOTS,
  CHECKLIST_TREE,
  DEPLOY_TREE,
} from "#svelte/nodes/integrationBlock/stories/storyBlocks.ts";
import { renderBlockUi } from "#svelte/staticRenderer/blockUi.ts";
import StandaloneTreeHarness from "./StandaloneTreeHarness.test.svelte";

const htmlOf = (props: ComponentProps<typeof IntegrationBlockStoryHarness> = {}) =>
  render(IntegrationBlockStoryHarness, { props }).body;

const bodyOf = (document: BlockUiDocument) =>
  Array.filter(document.content, ({ type }) => type !== "uiActions" && type !== "uiFooter");

const zoneOf = (document: BlockUiDocument) =>
  Array.flatMap(
    Array.filter(document.content, ({ type }) => type === "uiActions"),
    (zone: BlockUiNode): ReadonlyArray<BlockUiNode> => zone.content ?? [],
  );

const SHARE_TREE = block(
  "Everything a share page shows",
  ...bodyOf(DEPLOY_TREE),
  ...RELEASE_GATE.content,
  ...bodyOf(MENU),
  ...TABS.content,
  ...FORM.content,
  node("uiImage", {
    assetId: "asset_landscape",
    alt: "Canary error rate",
    aspect: "16:9",
    size: "md",
  }),
  node("uiChart", {
    kind: "bar",
    title: "Requests per region",
    series: [
      {
        name: "Requests",
        points: [
          { label: "EU", value: 120 },
          { label: "US", value: 180 },
        ],
      },
    ],
  }),
  node("uiActions", undefined, [...zoneOf(DEPLOY_TREE), ...zoneOf(MENU)]),
  node("uiFooter", undefined, [line("Started by Ada Lovelace")]),
);

describe("integration block node view on the server", () => {
  it("renders a full stored tree read-only for a share page", () => {
    const html = htmlOf({ tree: SHARE_TREE, host: "static" });

    expect(html).toMatch(/<div[^>]*data-integration-block=""[^>]*data-anchor-skip=""/u);
    expect(html).toContain("data-rei-copy-ignore");
    expect(html).toContain("Deploy web v2.4.0");
    expect(html).toContain("Open in Vercel");
    expect(html).toContain("Copy deploy id");
    expect(html).not.toContain("Roll back");
    expect(html).not.toContain("Save deadline");
    expect(html).toContain("4 files changed, 120 additions.");
    expect(html).toContain("Requests per region");
    expect(html).toMatch(/<img[^>]*src="data:image\/svg\+xml/u);
    expect(html).toContain(m.integration_blocks_frame_attribution({ app: "Acme Deploys" }));
    expect(html).not.toContain(m.common_labels_state_closed());
  });

  it("renders another workspace's snapshot read-only, named with its workspace, never closed", () => {
    const html = htmlOf({
      final: true,
      reopenable: true,
      canReopen: true,
      mirror: { name: "Acme Deploys", workspace: "Rocicorp", iconUrl: "https://cdn.test/acme.png" },
    });

    expect(html).toContain("Open in Vercel");
    expect(html).not.toContain("Roll back");
    expect(html).toContain(
      m.integration_blocks_frame_attribution_workspace({
        app: "Acme Deploys",
        workspace: "Rocicorp",
      }),
    );
    expect(html).toContain('src="https://cdn.test/acme.png"');
    expect(html).not.toContain(m.common_labels_state_closed());
    expect(html).not.toContain(m.integration_blocks_reopen());
  });

  it("marks blocks from someone else's test install, but not for their developer", () => {
    const chip = 'data-block-dev-install=""';

    expect(htmlOf({ developer: "member_ada" })).toContain(chip);
    expect(htmlOf({ developer: "member_ada" })).toContain(m.integration_blocks_frame_dev_install());
    expect(htmlOf({ developer: "viewer" })).not.toContain(chip);
    expect(htmlOf()).not.toContain(chip);
  });

  it("drops the system app's attribution from an agent block and ends the card after its content", () => {
    const html = htmlOf({
      tree: block("Agent chart", line("Most demo users stop before inviting a teammate.")),
      app: { name: "Reintersect", system: true },
    });

    expect(html).toContain("Most demo users stop before inviting a teammate.");
    expect(html).not.toContain("<footer");
    expect(html).not.toContain(m.integration_blocks_frame_attribution({ app: "Reintersect" }));
  });

  it("keeps actions live for an interactive host", () => {
    const html = htmlOf();

    expect(html).toContain("Roll back");
    expect(html).not.toContain(m.integration_blocks_reason_editing());
  });

  it("disables actions with a reason while the surrounding document is being edited", () => {
    const html = htmlOf({ host: "editing" });

    expect(html).toContain("Roll back");
    expect(html).toContain(m.integration_blocks_reason_editing());
  });

  it("falls back to the stored title and summary until the row arrives", () => {
    const html = htmlOf({ row: "loading" });

    expect(html).toContain("Deploy web v2.4.0");
    expect(html).toContain("waiting to be promoted to production.");
    expect(html).not.toContain("Roll back");
    expect(html).not.toContain(m.integration_blocks_load_failed());
  });

  it.each([
    ["the host has no block data", { adapters: false }],
    ["the row is missing", { row: "missing" }],
  ] as const)("falls back quietly when %s", (_, props) => {
    const html = htmlOf(props);

    expect(html).toContain("waiting to be promoted to production.");
    expect(html).not.toContain(m.integration_blocks_load_failed());
  });

  it("says the block didn't load when the row query fails", () => {
    expect(htmlOf({ row: "error" })).toContain(m.integration_blocks_load_failed());
  });

  it("says the block didn't load when nothing in its tree can render", () => {
    const html = htmlOf({ tree: block("Future block", node("uiHologram", { depth: 3 })) });

    expect(html).toContain("waiting to be promoted to production.");
    expect(html).toContain(m.integration_blocks_load_failed());
  });

  it("drops unsupported nodes without dropping their siblings", () => {
    const html = htmlOf({
      tree: block(
        "Mixed",
        line("Before"),
        node("uiHologram"),
        node("uiText", undefined, [text("Inline "), node("uiSparkle"), text("after")]),
      ),
    });

    expect(html).toContain("Before");
    expect(html).toContain("Inline");
    expect(html).toContain("after");
    expect(html).not.toContain("uiUnsupported");
    expect(html).not.toContain(m.integration_blocks_load_failed());
  });

  it("marks a closed block and offers reopen only to people who may reopen it", () => {
    const allowed = htmlOf({ final: true, reopenable: true, canReopen: true });
    const notReopenable = htmlOf({ final: true, reopenable: false, canReopen: true });
    const notAllowed = htmlOf({ final: true, reopenable: true, canReopen: false });
    const shared = htmlOf({ final: true, reopenable: true, canReopen: true, host: "static" });

    expect(allowed).toContain(m.common_labels_state_closed());
    expect(allowed).toMatch(/<button[^>]*>\s*Reopen\s*<\/button>/u);
    expect(allowed).toContain(m.integration_blocks_interactive_reason_closed());
    for (const html of [notReopenable, notAllowed, shared]) {
      expect(html).toContain(m.common_labels_state_closed());
      expect(html).not.toContain(m.integration_blocks_reopen());
    }
  });

  it("renders audience slots the viewer passes in place", () => {
    const html = htmlOf({ attrs: CHECKLIST_ATTRS, tree: CHECKLIST_TREE, slots: CHECKLIST_SLOTS });

    expect(html).toContain("Rollback plan");
    expect(html).toContain("Only you see this note.");
    expect(html.indexOf("QA signed off")).toBeLessThan(html.indexOf("Rollback plan"));
    expect(html.indexOf("Rollback plan")).toBeLessThan(html.indexOf("Ship after the Monday"));
  });

  it("renders nothing for audience slots the viewer does not pass", () => {
    const html = htmlOf({ attrs: CHECKLIST_ATTRS, tree: CHECKLIST_TREE, slots: [] });

    expect(html).toContain("QA signed off on Friday.");
    expect(html).toContain("Ship after the Monday standup.");
    expect(html).not.toContain("Rollback plan");
    expect(html).not.toContain("Only you see this note.");
  });

  it("never renders a slot inside itself", () => {
    const html = htmlOf({
      attrs: CHECKLIST_ATTRS,
      tree: block("Loop", node("uiAudienceSlot", { slot: "loop" })),
      slots: [
        {
          slot: "loop",
          tree: block("Loop", line("Looped once"), node("uiAudienceSlot", { slot: "loop" })),
        },
      ],
    });

    expect(html.split("Looped once")).toHaveLength(2);
  });

  it("renders a foreign tree statically even inside an interactive block", () => {
    const tree = block("Deploy", ...DEPLOY_TREE.content.slice(0, -1));

    expect(render(StandaloneTreeHarness, { props: { tree, standalone: false } }).body).toContain(
      "Roll back",
    );
    expect(render(StandaloneTreeHarness, { props: { tree, standalone: true } }).body).not.toContain(
      "Roll back",
    );
  });
});

describe("renderBlockUi", () => {
  it("renders nothing for an empty or unknown-only tree", () => {
    expect(Option.isNone(renderBlockUi({ type: "uiBlock", attrs: {}, content: [] }))).toBe(true);
    expect(Option.isNone(renderBlockUi(block("Unknown", node("uiHologram"))))).toBe(true);
    expect(Option.isNone(renderBlockUi("not a tree"))).toBe(true);
  });

  it("renders a sanitized tree", () => {
    expect(Option.isSome(renderBlockUi(DEPLOY_TREE))).toBe(true);
  });
});
