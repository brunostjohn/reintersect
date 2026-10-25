<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import VoiceMemoTranscriptSheetPlayground from "./VoiceMemoTranscriptSheetPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Circle chat/Tray/Voice memo transcript sheet",
    component: VoiceMemoTranscriptSheetPlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };
</script>

<Story name="Long transcript, dark" args={{ scenario: "long", theme: "dark" }} />

<Story name="Long transcript, light" args={{ scenario: "long", theme: "light" }} />

<Story
  name="Playing, the current line marked, dark"
  args={{ scenario: "long", theme: "dark", currentMs: 120_000 }}
/>

<Story name="Short transcript, dark" args={{ scenario: "short", theme: "dark" }} />

<Story name="Empty, dark" args={{ scenario: "empty", theme: "dark" }} />

<Story name="Phone, dark" args={{ scenario: "long", theme: "dark" }} globals={PHONE} />
