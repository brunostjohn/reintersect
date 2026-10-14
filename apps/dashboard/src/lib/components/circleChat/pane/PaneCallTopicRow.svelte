<script lang="ts">
  import Phone from "@lucide/svelte/icons/phone";
  import { m } from "@reintersect/copy/messages";
  import { callRecapPath } from "@reintersect/effect/schema";
  import { Timestamp } from "@reintersect/ui";

  interface CallTopicCall {
    readonly id: string;
    readonly postId: string | null;
    readonly title: string | null;
  }

  interface Props {
    call: CallTopicCall | undefined;
    at: number;
    teamSlug: string;
  }

  const { call, at, teamSlug }: Props = $props();

  const label = $derived(
    call?.title
      ? m.circle_chat_pane_call_topic_titled({ title: call.title })
      : m.circle_chat_pane_call_topic(),
  );
</script>

<div
  class="flex min-w-0 items-center gap-3 px-4 py-1.5 text-[13px] leading-5 text-muted-foreground"
  data-circle-pane-call-topic=""
>
  <span class="flex w-8 shrink-0 justify-center" aria-hidden="true">
    <Phone class="size-3.5" />
  </span>

  <span class="flex min-w-0 items-center gap-1.5">
    {#if call && call.postId !== null}
      <a
        href={callRecapPath({ teamSlug, postId: call.postId, callId: call.id })}
        class="min-w-0 truncate rounded-sm transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {label}
      </a>
    {:else}
      <span class="min-w-0 truncate">{label}</span>
    {/if}
    <span aria-hidden="true">·</span>
    <Timestamp size="xs" time={at} variant="timeOfDay" live={false} class="shrink-0 tabular-nums" />
  </span>
</div>
