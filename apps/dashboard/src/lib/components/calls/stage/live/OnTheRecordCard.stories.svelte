<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import OnTheRecordCard from "./OnTheRecordCard.svelte";
  import OnTheRecordPlayground from "./OnTheRecordPlayground.svelte";
  import { RECORD_TRANSCRIPTS } from "./recordFixtures";

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const { Story } = defineMeta({
    title: "Dashboard/Calls/On the record",
    component: OnTheRecordCard,
    parameters: { layout: "fullscreen" },
  });
</script>

<Story asChild name="Nothing to quote">
  <OnTheRecordPlayground transcript={RECORD_TRANSCRIPTS.empty} />
</Story>

<Story asChild name="One speaker">
  <OnTheRecordPlayground transcript={RECORD_TRANSCRIPTS.oneSpeaker} />
</Story>

<Story asChild name="Three speakers">
  <OnTheRecordPlayground transcript={RECORD_TRANSCRIPTS.threeSpeakers} />
</Story>

<Story asChild name="Trimmed">
  <OnTheRecordPlayground
    transcript={RECORD_TRANSCRIPTS.threeSpeakers}
    trim={{ start: 3, end: 22 }}
  />
</Story>

<Story asChild name="Posting">
  <OnTheRecordPlayground
    transcript={RECORD_TRANSCRIPTS.threeSpeakers}
    answer="hang"
    post="conversation"
  />
</Story>

<Story asChild name="Posted">
  <OnTheRecordPlayground transcript={RECORD_TRANSCRIPTS.oneSpeaker} post="conversation" />
</Story>

<Story asChild name="Dropped in chat">
  <OnTheRecordPlayground transcript={RECORD_TRANSCRIPTS.oneSpeaker} post="chat" />
</Story>

<Story asChild name="Failed">
  <OnTheRecordPlayground
    transcript={RECORD_TRANSCRIPTS.threeSpeakers}
    answer="failed"
    post="conversation"
  />
</Story>

<Story asChild name="Drop in chat failed">
  <OnTheRecordPlayground transcript={RECORD_TRANSCRIPTS.oneSpeaker} answer="failed" post="chat" />
</Story>

<Story asChild name="1:1 call" exportName="OneToOneCall">
  <OnTheRecordPlayground transcript={RECORD_TRANSCRIPTS.oneSpeaker} pair />
</Story>

<Story
  asChild
  name="1:1 call, posted to direct messages"
  exportName="OneToOneCallPostedToDirectMessages"
>
  <OnTheRecordPlayground transcript={RECORD_TRANSCRIPTS.oneSpeaker} post="conversation" pair />
</Story>

<Story asChild name="1:1 call, failed" exportName="OneToOneCallFailed">
  <OnTheRecordPlayground
    transcript={RECORD_TRANSCRIPTS.oneSpeaker}
    answer="failed"
    post="conversation"
    pair
  />
</Story>

<Story asChild name="Phone" globals={PHONE}>
  <OnTheRecordPlayground transcript={RECORD_TRANSCRIPTS.threeSpeakers} />
</Story>

<Story asChild name="Phone, 1:1 call" globals={PHONE}>
  <OnTheRecordPlayground transcript={RECORD_TRANSCRIPTS.oneSpeaker} pair />
</Story>

<Story asChild name="Phone trimmed" globals={PHONE}>
  <OnTheRecordPlayground
    transcript={RECORD_TRANSCRIPTS.threeSpeakers}
    trim={{ start: 3, end: 22 }}
  />
</Story>

<Story asChild name="Phone, nothing to quote" globals={PHONE}>
  <OnTheRecordPlayground transcript={RECORD_TRANSCRIPTS.empty} />
</Story>

<Story asChild name="Phone, one speaker" globals={PHONE}>
  <OnTheRecordPlayground transcript={RECORD_TRANSCRIPTS.oneSpeaker} />
</Story>

<Story asChild name="Phone, posting" globals={PHONE}>
  <OnTheRecordPlayground
    transcript={RECORD_TRANSCRIPTS.threeSpeakers}
    answer="hang"
    post="conversation"
  />
</Story>

<Story asChild name="Phone, failed" globals={PHONE}>
  <OnTheRecordPlayground
    transcript={RECORD_TRANSCRIPTS.threeSpeakers}
    answer="failed"
    post="conversation"
  />
</Story>
