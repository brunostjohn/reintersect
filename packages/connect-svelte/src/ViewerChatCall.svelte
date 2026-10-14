<script lang="ts">
  import type { ViewChatCall } from "./types";
  import Phone from "@lucide/svelte/icons/phone";
  import { m } from "@reintersect/copy/messages";
  import ViewerCallCard from "./ViewerCallCard.svelte";
  import ViewerChatTime from "./ViewerChatTime.svelte";
  import { useViewerContent } from "./viewerContentStore.svelte";
  import { callOf } from "./viewerNodeData";

  interface Props {
    row: ViewChatCall;
  }

  const { row }: Props = $props();

  const viewer = useViewerContent();

  const call = $derived(viewer === undefined ? undefined : callOf(viewer.resources, row.callId));
</script>

{#if call}
  <div class="px-2 pb-0.5 pt-3" data-call-id={row.callId} data-testid="connect-viewer-chat-call">
    <div class="flex gap-3">
      <div class="flex w-8 shrink-0 justify-center">
        <span class="grid size-8 place-items-center rounded-full bg-muted text-muted-foreground">
          <Phone class="size-4" aria-hidden="true" />
        </span>
      </div>

      <div class="min-w-0 flex-1">
        <div class="flex min-w-0 items-center gap-2">
          <p class="truncate text-sm font-semibold leading-5">{m.calls_recap_card_label()}</p>
          <ViewerChatTime time={row.createdAt} />
        </div>

        <div class="mt-1 max-w-xl">
          <ViewerCallCard {call} />
        </div>
      </div>
    </div>
  </div>
{/if}
