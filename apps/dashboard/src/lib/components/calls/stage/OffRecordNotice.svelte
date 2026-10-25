<script lang="ts">
  import type { CallOffRecord } from "$lib/components/calls/types";
  import EarOff from "@lucide/svelte/icons/ear-off";
  import { m } from "@reintersect/copy/messages";
  import { useCallNoun } from "$lib/components/calls/callNoun.svelte";
  import NoticeAction from "./NoticeAction.svelte";
  import NoticeCard from "./NoticeCard.svelte";

  interface Props {
    offRecord: CallOffRecord;
    selfName: string | null;
    pending?: boolean;
    onResume?: () => void;
  }

  const { offRecord, selfName, pending = false, onResume }: Props = $props();

  const callNoun = useCallNoun();

  const text = $derived.by(() => {
    const { byName } = offRecord;

    if (byName === null) return m.calls_stage_off_record_notice({ noun: callNoun() });
    if (byName === selfName) return m.calls_stage_off_record_notice_you({ noun: callNoun() });

    return m.calls_stage_off_record_notice_by({ name: byName, noun: callNoun() });
  });
</script>

<NoticeCard>
  <EarOff class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
  <span class={onResume ? undefined : "pr-1.5"}>{text}</span>

  {#if onResume}
    <NoticeAction {pending} onclick={onResume}>{m.calls_stage_off_record_resume()}</NoticeAction>
  {/if}
</NoticeCard>
