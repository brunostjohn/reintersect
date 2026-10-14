<script lang="ts">
  import type { LabCall } from "./types";
  import Phone from "@lucide/svelte/icons/phone";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn } from "@reintersect/ui";
  import { FaceStack } from "$lib/components/circleChat/primitives";
  import LabFace from "./LabFace.svelte";

  interface Props {
    call: LabCall;
    class?: string;
  }

  const { call, class: className }: Props = $props();
</script>

<div
  class={cn(
    "@container/call flex items-center gap-3 rounded-xl border border-border/70 px-3.5 py-2.5",
    className,
  )}
>
  <span class="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted">
    <Phone class="size-3.5 text-foreground/80" aria-hidden="true" />
  </span>
  <div class="min-w-0 flex-1">
    <p class="truncate text-sm font-medium leading-5 text-foreground">{call.title}</p>
    <p class="flex items-center gap-1.5 text-xs leading-4 text-muted-foreground">
      {#if call.live}
        <span
          class="size-1.5 rounded-full bg-brand-600 dark:bg-brand-300"
          aria-hidden="true"
        ></span>
        <span class="text-foreground/80">{m.notifications_lab_live_now()}</span>
      {:else}
        <span class="text-foreground/80"
          >{m.notifications_lab_starts({ startsIn: call.startsIn })}</span
        >
      {/if}
      <span aria-hidden="true">·</span>
      <span class="truncate">{call.circle.emoji} {call.circle.name}</span>
    </p>
  </div>
  <FaceStack faces={call.people} key={(person) => person.id} class="hidden @[24rem]/call:flex">
    {#snippet face(person)}
      <LabFace {person} class="size-full" />
    {/snippet}
  </FaceStack>
  <Button
    variant="outline"
    size="sm"
    class="h-7 shrink-0 rounded-md border-border/70 px-3 text-[13px] font-medium"
  >
    {m.notifications_lab_action_join()}
  </Button>
</div>
