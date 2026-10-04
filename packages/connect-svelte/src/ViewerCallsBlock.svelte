<script lang="ts">
  import Phone from "@lucide/svelte/icons/phone";
  import { m } from "@reintersect/copy/messages";
  import ViewerCallCard from "./ViewerCallCard.svelte";
  import { viewerCallsOf } from "./viewerCalls";
  import { useViewerContent } from "./viewerContentStore.svelte";

  interface Props {
    callIds: ReadonlyArray<string>;
  }

  const { callIds }: Props = $props();

  const headingId = $props.id();
  const viewer = useViewerContent();

  const calls = $derived(viewer === undefined ? [] : viewerCallsOf(viewer.resources, callIds));
  const heading = $derived(
    calls.length > 1
      ? m.calls_recap_block_heading_count({ count: calls.length })
      : m.calls_recap_block_heading(),
  );
</script>

{#if calls.length > 0}
  <section
    class="@container -mt-2 flex flex-col"
    aria-labelledby={headingId}
    data-testid="connect-viewer-calls"
  >
    <h2
      id={headingId}
      class="flex items-center gap-1.5 py-1 text-xs font-medium text-muted-foreground"
    >
      <Phone class="size-3.5 shrink-0" aria-hidden="true" />
      <span>{heading}</span>
    </h2>
    <div class="flex flex-col gap-1.5 pt-1">
      {#each calls as call (call.id)}
        <ViewerCallCard {call} />
      {/each}
    </div>
  </section>
{/if}
