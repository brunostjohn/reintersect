<script lang="ts">
  import ChevronLeft from "@lucide/svelte/icons/chevron-left";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";

  interface Props {
    onback: () => void;
  }

  const { onback }: Props = $props();
</script>

<Button
  variant="ghost"
  size="icon"
  class="-ms-1 size-8 shrink-0 rounded-full text-muted-foreground hover:text-foreground [@container_activity_(min-width:48rem)]:hidden"
  aria-label={m.common_actions_back()}
  onclick={onback}
>
  <ChevronLeft class="size-4" />
</Button>
