<script lang="ts">
  import VolumeX from "@lucide/svelte/icons/volume-x";
  import { m } from "@reintersect/copy/messages";
  import NoticeAction from "./NoticeAction.svelte";
  import NoticeCard from "./NoticeCard.svelte";

  interface Props {
    onStartAudio: () => void;
    class?: string;
  }

  const { onStartAudio, class: className }: Props = $props();
</script>

<NoticeCard class={className}>
  <VolumeX class="size-4 shrink-0 text-muted-foreground" />
  <span>{m.calls_stage_audio_blocked()}</span>
  <NoticeAction onclick={onStartAudio}>{m.calls_stage_audio_turn_on()}</NoticeAction>
</NoticeCard>
