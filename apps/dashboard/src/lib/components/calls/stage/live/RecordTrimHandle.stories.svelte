<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import OnTheRecordPlayground from "./OnTheRecordPlayground.svelte";
  import RecordTrimHandle from "./RecordTrimHandle.svelte";
  import { RECORD_TRANSCRIPTS } from "./recordFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Calls/On the record/Trim handles",
    component: RecordTrimHandle,
    parameters: { layout: "fullscreen" },
  });
</script>

<Story asChild name="Around the whole quote">
  <OnTheRecordPlayground transcript={RECORD_TRANSCRIPTS.oneSpeaker} />
</Story>

<Story asChild name="Moved inside a turn">
  <OnTheRecordPlayground transcript={RECORD_TRANSCRIPTS.oneSpeaker} trim={{ start: 3, end: 13 }} />
</Story>

<Story asChild name="Locked while posting">
  <OnTheRecordPlayground
    transcript={RECORD_TRANSCRIPTS.oneSpeaker}
    trim={{ start: 3, end: 13 }}
    answer="hang"
    post="conversation"
  />
</Story>
