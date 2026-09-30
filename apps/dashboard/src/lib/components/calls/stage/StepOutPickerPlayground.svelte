<script lang="ts">
  import { Button } from "@reintersect/ui";
  import CallStoryFrame from "$lib/components/calls/stories/CallStoryFrame.svelte";
  import StepOutPicker from "./StepOutPicker.svelte";
  import { formatAwayClock } from "./stepOutTime";

  interface Props {
    phone?: boolean;
  }

  const { phone = false }: Props = $props();

  let open = $state(true);
  let anchor = $state<HTMLElement | null>(null);
  let chosen = $state<number | null>(null);
</script>

<CallStoryFrame class="flex h-dvh flex-col items-center justify-end gap-3 p-6">
  <p class="text-xs text-muted-foreground">
    {chosen === null ? "Nothing chosen yet" : `Stepped out until ${formatAwayClock(chosen)}`}
  </p>

  <div bind:this={anchor} class="flex">
    <Button variant="destructive" class="rounded-full" onclick={() => (open = true)}>
      Open the picker
    </Button>
  </div>
</CallStoryFrame>

<StepOutPicker bind:open {phone} {anchor} onStepOut={(untilMs) => (chosen = untilMs)} />
