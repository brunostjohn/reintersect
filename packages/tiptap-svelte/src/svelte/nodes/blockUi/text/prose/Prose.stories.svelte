<script module lang="ts">
  import type { BlockUiNode } from "@reintersect/tiptap/isomorphic/blockUi";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import BlockUiStoryHarness from "#svelte/nodes/blockUi/frame/BlockUiStoryHarness.svelte";
  import {
    BOLD,
    block,
    CODE,
    header,
    link,
    node,
    paragraph,
    text,
  } from "#svelte/nodes/blockUi/frame/storyTree.ts";

  const { Story } = defineMeta({
    title: "Tiptap/Block UI/Text/Prose",
    component: BlockUiStoryHarness,
  });

  const DARK = { darkMode: { current: "dark" } };

  const item = (...content: ReadonlyArray<BlockUiNode>) =>
    node("listItem", undefined, [paragraph(...content)]);

  const RELEASE_NOTES = block(
    "Release notes for billing v3",
    header({ title: [text("Billing v3 release notes")] }),
    node("uiProse", undefined, [
      paragraph(
        text("This release moves billing to the new "),
        text("ledger", [BOLD]),
        text(". Read the "),
        text("migration guide", [link("https://docs.example.com/billing/v3")]),
        text(" before Thursday."),
      ),
      node("heading", { level: 2 }, [text("What changes")]),
      node("bulletList", undefined, [
        item(text("Invoices are generated nightly.")),
        item(text("Refunds post within one hour.")),
        item(
          text("Exports keep the "),
          text("v2", [CODE]),
          text(" column order until the end of the quarter."),
        ),
      ]),
      node("heading", { level: 3 }, [text("Rollout")]),
      node("orderedList", { start: 1, type: null }, [
        item(text("Enable the ledger for internal workspaces.")),
        item(text("Move 10% of customers, then everyone.")),
      ]),
      node("blockquote", undefined, [
        paragraph(text("Keep the old exports running until finance signs off.")),
      ]),
    ]),
  );

  const HEADINGS = block(
    "Prose headings at every level",
    node("uiProse", undefined, [
      node("heading", { level: 1 }, [text("Heading level 1")]),
      paragraph(text("Headings rank below the block title and never outsize it.")),
      node("heading", { level: 2 }, [text("Heading level 2")]),
      paragraph(text("Level 2 and 3 share the label size, one step under level 1.")),
      node("heading", { level: 3 }, [text("Heading level 3")]),
      paragraph(text("Level 3 sits closest to body text.")),
    ]),
  );

  const NESTED = block(
    "Nested lists in prose",
    node("uiProse", undefined, [
      node("bulletList", undefined, [
        node("listItem", undefined, [
          paragraph(text("Platform")),
          node("bulletList", undefined, [
            item(text("Upgrade the queue workers.")),
            item(text("Rotate the signing keys.")),
          ]),
        ]),
        item(text("Billing")),
      ]),
    ]),
  );

  const CODE_BLOCK = block(
    "A command in prose",
    node("uiProse", undefined, [
      paragraph(text("Deploy a preview with:")),
      node("codeBlock", { language: "bash" }, [
        text(
          "npx reintersect deploy --preview --app acme-deploys --workspace platform --message 'Review tab with line comments'",
        ),
      ]),
    ]),
  );

  const LONG = block(
    "Long prose clamps at twelve lines",
    node(
      "uiProse",
      undefined,
      Array.from({ length: 8 }, (_, index) =>
        paragraph(
          text(
            `Step ${index + 1}. The export worker restarted while the queue drained, so every step here repeats until the clamp has something to hide.`,
          ),
        ),
      ),
    ),
  );
</script>

<Story name="Release notes" args={{ tree: RELEASE_NOTES }} />
<Story name="Release notes, dark" args={{ tree: RELEASE_NOTES }} parameters={DARK} />
<Story name="Release notes, narrow" args={{ tree: RELEASE_NOTES, width: "narrow" }} />
<Story name="Headings" args={{ tree: HEADINGS }} />
<Story name="Nested lists" args={{ tree: NESTED }} />
<Story name="Code block, narrow wraps" args={{ tree: CODE_BLOCK, width: "narrow" }} />
<Story name="Code block, thread scrolls" args={{ tree: CODE_BLOCK }} />
<Story name="Long prose with Show more" args={{ tree: LONG }} />
<Story name="Long prose with Show more, dark" args={{ tree: LONG, theme: "dark" }} />
