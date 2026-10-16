<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import BlockUiStoryHarness from "#svelte/nodes/blockUi/frame/BlockUiStoryHarness.svelte";
  import { block, header, node, paragraph, text } from "#svelte/nodes/blockUi/frame/storyTree.ts";

  const { Story } = defineMeta({
    title: "Tiptap/Block UI/Text/Quote",
    component: BlockUiStoryHarness,
  });

  const DARK = { darkMode: { current: "dark" } };

  const HEADER = header({ title: [text("Ticket 4812: export totals are off")] });

  const quote = (attrs: Record<string, string> | undefined, ...lines: ReadonlyArray<string>) =>
    node(
      "uiQuote",
      attrs,
      lines.map((value) => paragraph(text(value))),
    );

  const ATTRIBUTED = block(
    "Customer quote on ticket 4812",
    HEADER,
    quote(
      {
        by: "Grace Hopper",
        at: "2026-10-02T15:04:00Z",
        href: "https://support.example.com/t/4812",
      },
      "The export finished, but the totals are off by one row.",
    ),
  );

  const UNLINKED = block(
    "Customer quote without a link",
    HEADER,
    quote({ by: "Grace Hopper", at: "2026-10-02" }, "The totals are off by one row again."),
  );

  const SOURCE_ONLY = block(
    "Quote with only a source link",
    HEADER,
    quote({ href: "https://support.example.com/t/4812" }, "Exports have been wrong since Monday."),
  );

  const BARE = block("Quote without attribution", quote(undefined, "Ship it on Thursday."));

  const MULTI = block(
    "Long multi-paragraph quote",
    HEADER,
    quote(
      {
        by: "Grace Hopper, Head of Finance Operations at a very large customer",
        at: "2026-10-02T15:04:00Z",
      },
      "The export finished, but the totals are off by one row. We reconcile these every morning, so the mismatch blocks the whole close.",
      "Could someone confirm whether the nightly ledger job ran twice? Our audit log shows two runs eleven minutes apart.",
    ),
  );
</script>

<Story name="Attributed and linked" args={{ tree: ATTRIBUTED }} />
<Story name="Attributed and linked, dark" args={{ tree: ATTRIBUTED }} parameters={DARK} />
<Story name="Attributed without a link" args={{ tree: UNLINKED }} />
<Story name="Source link only" args={{ tree: SOURCE_ONLY }} />
<Story name="No attribution" args={{ tree: BARE }} />
<Story name="Long, narrow" args={{ tree: MULTI, width: "narrow" }} />
