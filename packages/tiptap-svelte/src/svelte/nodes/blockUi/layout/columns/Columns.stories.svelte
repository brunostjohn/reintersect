<script module lang="ts">
  import type { BlockUiNode } from "@reintersect/tiptap/isomorphic/blockUi";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import BlockUiStoryHarness from "#svelte/nodes/blockUi/frame/BlockUiStoryHarness.svelte";
  import { block, columns, header, line, text } from "#svelte/nodes/blockUi/frame/storyTree.ts";

  const { Story } = defineMeta({
    title: "Tiptap/Block UI/Layout/Columns",
    component: BlockUiStoryHarness,
  });

  const stat = (label: string, value: string): ReadonlyArray<BlockUiNode> => [
    line(label, { muted: true }),
    line(value),
  ];

  const TWO = block(
    "Deploy details in two columns",
    header({ title: [text("web: production deployment")] }),
    columns(stat("Region", "iad1, fra1"), stat("Runtime", "Node.js 24")),
  );

  const THREE = block(
    "Service health in three columns",
    header({ title: [text("Service health")] }),
    columns(
      stat("Error rate", "0.2%"),
      stat("p95 latency", "182 ms"),
      stat("Throughput", "1,240 rpm"),
    ),
  );

  const UNEVEN = block(
    "Columns with uneven content",
    columns(
      [
        line("What changed", { muted: true }),
        line(
          "Billing moves to the new ledger. Invoices are generated nightly and refunds post within one hour. Existing exports keep working until the end of the quarter.",
        ),
      ],
      [line("Owner", { muted: true }), line("Payments team")],
    ),
  );
</script>

<Story name="Two columns" args={{ tree: TWO }} />
<Story name="Two columns, narrow stack" args={{ tree: TWO, width: "narrow" }} />
<Story name="Three columns, wide" args={{ tree: THREE, width: "wide" }} />
<Story name="Three columns, wide, dark" args={{ tree: THREE, width: "wide", theme: "dark" }} />
<Story name="Three columns stack at thread width" args={{ tree: THREE }} />
<Story name="Three columns, narrow" args={{ tree: THREE, width: "narrow" }} />
<Story name="Uneven content" args={{ tree: UNEVEN }} />
