<script lang="ts">
  import type { IntegrationBlockInactiveReason } from "@reintersect/tiptap/isomorphic/blockUiView";
  import Unplug from "@lucide/svelte/icons/unplug";
  import { inactiveNoteText } from "@reintersect/tiptap/isomorphic/blockUiView";

  interface Props {
    reason: IntegrationBlockInactiveReason;
    app: string | undefined;
  }

  const { reason, app }: Props = $props();
</script>

<div
  class="flex min-w-0 items-start gap-1.5 text-[13px] font-normal leading-[18px] text-muted-foreground"
  data-integration-block-inactive={reason}
>
  <span class="flex h-[18px] w-4 shrink-0 items-center justify-center">
    <Unplug class="size-3.5" aria-hidden="true" />
  </span>
  <span class="min-w-0">{inactiveNoteText({ reason, app })}</span>
</div>
