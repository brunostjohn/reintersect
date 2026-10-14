<script lang="ts">
  import type { CallTranscriptLine } from "$lib/components/calls/types";
  import type { RecordDestination } from "./onTheRecord.svelte";
  import type { RecordTrim } from "./recordDraft";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { onMount } from "svelte";
  import LiveStoryStage from "./LiveStoryStage.svelte";
  import OnTheRecordCard from "./OnTheRecordCard.svelte";
  import { OnTheRecord } from "./onTheRecord.svelte";
  import { RECORD_TIMELINE_ORIGIN_MS } from "./recordFixtures";
  import { useRecordKey } from "./useRecordKey.svelte";

  type StoryAnswer = "posted" | "failed" | "hang";

  interface Props {
    transcript: readonly CallTranscriptLine[];
    answer?: StoryAnswer;
    trim?: RecordTrim;
    post?: RecordDestination;
    pair?: boolean;
  }

  const { transcript, answer = "posted", trim, post, pair = false }: Props = $props();

  const ANSWER_MS = 900;

  const settle = () =>
    new Promise<boolean>((resolve) => {
      if (answer !== "hang") setTimeout(() => resolve(answer === "posted"), ANSWER_MS);
    });

  const record = new OnTheRecord({
    enabled: () => true,
    transcript: () => transcript,
    target: () => ({
      callId: "call-story",
      postId: pair ? null : "post-story",
      timelineOriginMs: RECORD_TIMELINE_ORIGIN_MS,
      conversationCopy: pair
        ? { post: m.calls_dm_record_post(), posted: m.calls_dm_record_posted() }
        : undefined,
      actions: { postToConversation: settle },
    }),
    dropInChat: settle,
  });

  useRecordKey(record);

  onMount(() => {
    record.show("key");

    if (trim) {
      record.trimTo("start", trim.start);
      record.trimTo("end", trim.end);
    }

    if (post) void record.post(post);
  });
</script>

<LiveStoryStage>
  {#if record.open}
    <OnTheRecordCard {record} />
  {/if}

  {#snippet below()}
    {#if !record.open}
      <div class="flex justify-center">
        <Button variant="outline" size="sm" class="h-7" onclick={() => record.show("menu")}>
          Put it on the record again
        </Button>
      </div>
    {/if}
  {/snippet}
</LiveStoryStage>
