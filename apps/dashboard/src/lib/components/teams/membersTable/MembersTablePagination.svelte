<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";

  interface Props {
    canGoNext: boolean;
    canGoPrevious: boolean;
    onNext: () => void;
    onPrevious: () => void;
  }

  const { canGoNext, canGoPrevious, onNext, onPrevious }: Props = $props();
</script>

<div class="flex items-center justify-end space-x-2 pt-3">
  <Button
    variant="outline"
    size="sm"
    class="h-8 rounded-md px-3 text-[13px]"
    onclick={onPrevious}
    disabled={!canGoPrevious}
  >
    {m.common_actions_previous()}
  </Button>
  <Button
    variant="outline"
    size="sm"
    class="h-8 rounded-md px-3 text-[13px]"
    onclick={onNext}
    disabled={!canGoNext}
  >
    {m.common_actions_next()}
  </Button>
</div>
