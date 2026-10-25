<script lang="ts">
  import Clock from "@lucide/svelte/icons/clock";
  import X from "@lucide/svelte/icons/x";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { useCallNoun } from "$lib/components/calls/callNoun.svelte";
  import NoticeCard from "./NoticeCard.svelte";

  interface Props {
    minutes: number;
    onDismiss: () => void;
    class?: string;
  }

  const { minutes, onDismiss, class: className }: Props = $props();

  const callNoun = useCallNoun();

  const label = $derived(m.calls_stage_cap_warning({ count: minutes, noun: callNoun() }));
</script>

<NoticeCard class={className}>
  <Clock class="size-4 shrink-0 text-muted-foreground" />
  <span>{label}</span>
  <Button
    variant="ghost"
    size="icon"
    class="size-8 rounded-md text-muted-foreground"
    aria-label={m.common_actions_dismiss()}
    onclick={onDismiss}
  >
    <X />
  </Button>
</NoticeCard>
