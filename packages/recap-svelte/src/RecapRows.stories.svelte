<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import RecapRowsPlayground from "./RecapRowsPlayground.svelte";

  const { Story } = defineMeta({
    title: "Recap/Rows",
    component: RecapRowsPlayground,
    parameters: {
      layout: "centered",
      docs: {
        description: {
          component:
            "The row components any virtual list renders: transcript rows show the speaker only when the previous row is someone else, chat rows show read-only reactions, plus the skeleton and retry rows at a list's edges. A permalink or cited row gets the violet ring and nothing else.",
        },
      },
    },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };
  const LIGHT = { darkMode: { current: "light" } };
  const OFF_RECORD_GAPS = [
    { startMs: 58_000, endMs: 70_000 },
    { startMs: 102_000, endMs: null },
  ];
</script>

<Story name="Transcript, chat, loading and retry rows" />

<Story name="Nothing highlighted" args={{ highlightSeq: -1 }} />

<Story
  name="Permalink ring on a chat message"
  args={{ highlightSeq: -1, highlightMessage: "chat-2" }}
/>

<Story
  name="Permalink rings, light mode"
  args={{ highlightMessage: "chat-2" }}
  parameters={LIGHT}
/>

<Story name="On a phone" globals={PHONE} />

<Story name="Off the record gaps" args={{ highlightSeq: -1, gaps: OFF_RECORD_GAPS }} />

<Story
  name="Off the record gaps, light mode"
  args={{ highlightSeq: -1, gaps: OFF_RECORD_GAPS }}
  parameters={LIGHT}
/>

<Story
  name="Off the record gaps on a phone"
  args={{ highlightSeq: -1, gaps: OFF_RECORD_GAPS }}
  globals={PHONE}
/>
