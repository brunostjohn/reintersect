<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { Skeleton } from "@reintersect/ui";

  interface Props {
    complete: boolean;
    error: unknown;
  }

  const { complete, error }: Props = $props();
</script>

{#if error !== undefined}
  <p role="alert" class="text-[13px] text-muted-foreground">{m.connect_roster_load_failed()}</p>
{:else if !complete}
  <div role="status" aria-label={m.connect_roster_loading()} aria-busy="true" class="space-y-3">
    <Skeleton class="h-3.5 w-36 max-w-[60%]" />
    <Skeleton class="h-7 w-full rounded-md" />
  </div>
{/if}
