<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import RecapTranscriptQuotesPlayground from "./RecapTranscriptQuotesPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Calls/Recap transcript quotes",
    component: RecapTranscriptQuotesPlayground,
    parameters: {
      layout: "centered",
      docs: {
        description: {
          component:
            "Quoting the recap transcript. Members select words inside one line, across the lines of a turn or across turns, then reply with them or copy them as a quote. Lines carry no reactions.",
        },
      },
    },
  });
</script>

<Story name="Transcript" />

<Story name="Selection inside one line" args={{ select: "segment" }} />

<Story name="Selection across lines of a turn" args={{ select: "turn" }} />

<Story name="Selection across turns" args={{ select: "turns" }} />

<Story
  name="Light mode"
  parameters={{ darkMode: { current: "light" } }}
  args={{ select: "segment" }}
/>
