<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import BlockUiDataStoryHarness from "#svelte/nodes/blockUi/data/BlockUiDataStoryHarness.svelte";
  import { badge, node, person, status, text } from "#svelte/nodes/blockUi/data/storyNodes.ts";

  const { Story } = defineMeta({
    title: "Tiptap/Block UI/Data/Facts",
    component: BlockUiDataStoryHarness,
  });

  const fact = (label: string, ...content: ReturnType<typeof text>[]) =>
    node("uiFact", { label }, content);

  const POPULATED = [
    node("uiFacts", {}, [
      fact("Status", status("running", "In review")),
      fact("Owner", person({ name: "Grace Hopper" })),
      fact("Priority", badge({ label: "High", tone: "warning" })),
      fact("Customer", text("Acme Corporation")),
      fact("Renewal", text("12 November 2026")),
    ]),
  ];

  const LONG = [
    node("uiFacts", {}, [
      fact(
        "Summary",
        text(
          "Checkout times out when the payment provider takes longer than eight seconds, mostly from 01:00 to 02:30 UTC.",
        ),
      ),
      fact("A rather long field label", text("Short value")),
      fact("Trace", text("trace_01J9ZP3V4X6Y8Z0A2B4C6D8E0F2G4H6J8K0M2N4P6Q8R")),
    ]),
  ];
</script>

<Story name="Populated" args={{ content: POPULATED }} />
<Story name="Long values" args={{ content: LONG }} />
<Story name="Narrow" args={{ content: [...POPULATED, ...LONG], width: "narrow" }} />
<Story name="Dark" args={{ content: POPULATED, theme: "dark" }} />
