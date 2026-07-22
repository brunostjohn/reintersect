<script lang="ts">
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
    Previous
  </Button>
  <Button
    variant="outline"
    size="sm"
    class="h-8 rounded-md px-3 text-[13px]"
    onclick={onNext}
    disabled={!canGoNext}
  >
    Next
  </Button>
</div>
