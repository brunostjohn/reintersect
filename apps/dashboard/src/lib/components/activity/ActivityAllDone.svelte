<script lang="ts">
  import type { ActivityTab } from "./types";
  import CircleCheck from "@lucide/svelte/icons/circle-check";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { settle } from "./activityMotion";

  interface Props {
    tab: ActivityTab;
    worthKnowing: number;
    onshow: () => void;
  }

  const { tab, worthKnowing, onshow }: Props = $props();
</script>

<div
  class="flex flex-1 flex-col items-center justify-center gap-1 px-6 py-16 text-center"
  role="status"
  in:settle
>
  <CircleCheck class="mb-2 size-5 text-muted-foreground" aria-hidden="true" />
  {#if tab === "needsYou"}
    <p class="text-sm font-medium text-foreground">{m.activity_all_done_title()}</p>
    <p class="max-w-xs text-pretty text-[13px] text-muted-foreground">
      {worthKnowing > 0
        ? m.activity_all_done_body({ count: worthKnowing })
        : m.activity_nothing_needs_you()}
    </p>
    {#if worthKnowing > 0}
      <Button
        variant="outline"
        size="sm"
        class="mt-3 h-8 rounded-md border-border/70 text-[13px]"
        onclick={onshow}
      >
        {m.activity_all_done_action()}
      </Button>
    {/if}
  {:else}
    <p class="text-sm font-medium text-foreground">{m.activity_worth_knowing_empty()}</p>
  {/if}
</div>
