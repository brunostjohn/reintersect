<script lang="ts">
  import type { ActivityFilter } from "./types";
  import CircleCheck from "@lucide/svelte/icons/circle-check";
  import Inbox from "@lucide/svelte/icons/inbox";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { settle } from "./activityMotion";

  interface Props {
    filter: ActivityFilter;
    onshowall: () => void;
  }

  const { filter, onshowall }: Props = $props();
</script>

<div
  class="flex flex-1 flex-col items-center justify-center gap-1 px-6 py-16 text-center"
  role="status"
  in:settle
>
  {#if filter === "unread"}
    <CircleCheck class="mb-2 size-5 text-muted-foreground" aria-hidden="true" />
    <p class="text-sm font-medium text-foreground">{m.activity_unread_empty_title()}</p>
    <Button
      variant="outline"
      size="sm"
      class="mt-3 h-8 rounded-md border-border/70 text-[13px]"
      onclick={onshowall}
    >
      {m.activity_show_all()}
    </Button>
  {:else}
    <Inbox class="mb-2 size-5 text-muted-foreground" aria-hidden="true" />
    <p class="text-sm font-medium text-foreground">{m.activity_empty_title()}</p>
    <p class="max-w-xs text-pretty text-[13px] text-muted-foreground">{m.activity_empty_body()}</p>
  {/if}
</div>
