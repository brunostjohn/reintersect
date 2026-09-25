<script lang="ts">
  import CircleHelp from "@lucide/svelte/icons/circle-help";
  import { m } from "@reintersect/copy/messages";
  import { captureMessage } from "@sentry/svelte";
  import { onMount } from "svelte";
  import MentionShell from "./MentionShell.svelte";

  interface Props {
    id: string;
    label: string;
    serializedType: string;
    emoji?: string | null;
    contextLabel?: string | null;
    class?: string;
  }

  const { id, label, serializedType, emoji, contextLabel, class: className }: Props = $props();

  onMount(() => {
    captureMessage("Unsupported mention type rendered", {
      level: "error",
      tags: { mentionType: serializedType },
      extra: { mentionId: id },
    });
  });
</script>

<MentionShell
  {id}
  {label}
  {serializedType}
  typeLabel={m.mentions_type_unknown()}
  {emoji}
  {contextLabel}
  status="unsupported"
  unavailableTitle={m.mentions_unsupported_type()}
  class={className}
>
  {#snippet chip()}
    <span
      class="bg-muted text-muted-foreground flex size-3.5 shrink-0 select-none items-center justify-center rounded-md text-[0.65em] font-semibold"
      >?</span
    >
    <span class="truncate no-underline decoration-transparent">{label}</span>
  {/snippet}
  {#snippet details()}
    <div class="flex min-w-0 items-center gap-2.5">
      <span
        class="bg-muted text-muted-foreground flex size-8 shrink-0 items-center justify-center rounded-lg"
      >
        <CircleHelp class="size-3.5" aria-hidden="true" />
      </span>
      <div class="min-w-0">
        <p class="truncate text-sm font-medium leading-tight">{label}</p>
        <p class="text-muted-foreground mt-1 text-xs leading-tight">
          {m.mentions_unsupported_type()}
        </p>
      </div>
    </div>
  {/snippet}
</MentionShell>
