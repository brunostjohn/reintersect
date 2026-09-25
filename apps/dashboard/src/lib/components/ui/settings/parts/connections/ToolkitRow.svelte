<script lang="ts">
  import type { ToolkitSummary } from "@reintersect/backend/schema";
  import Check from "@lucide/svelte/icons/check";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { ToolkitPresentationIcon } from "$lib/components/connections";

  interface Props {
    toolkit: ToolkitSummary;
    connected: boolean;
    busy: boolean;
    disabled: boolean;
    onSelect: (toolkit: ToolkitSummary) => void;
  }

  const { toolkit, connected, busy, disabled, onSelect }: Props = $props();
</script>

<div class="flex items-center gap-3.5 border-b border-border/60 px-4 py-3.5 sm:px-5">
  <ToolkitPresentationIcon slug={toolkit.slug} name={toolkit.name} />

  <span class="min-w-0 flex-1">
    <span class="block truncate text-sm font-medium">{toolkit.name}</span>
    {#if toolkit.description}
      <span class="mt-px block truncate text-[13px] text-muted-foreground">
        {toolkit.description}
      </span>
    {/if}
  </span>

  <div class="flex h-8 w-[7.75rem] shrink-0 items-center justify-end">
    {#if connected}
      <span class="flex items-center gap-1.5 text-[13px] text-muted-foreground">
        <Check class="size-4" />
        {m.common_status_connected()}
      </span>
    {:else}
      <Button
        variant="outline"
        size="sm"
        class="h-8 rounded-full px-3 text-[13px]"
        disabled={disabled || busy}
        onclick={() => onSelect(toolkit)}
      >
        {#if busy}
          <LoaderCircle class="size-3.5 animate-spin" />
          {m.common_status_connecting()}
        {:else}
          {m.common_actions_connect()}
        {/if}
      </Button>
    {/if}
  </div>
</div>
