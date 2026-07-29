<script lang="ts">
  import CircleAlert from "@lucide/svelte/icons/circle-alert";
  import { Button } from "@reintersect/ui";
  import { testIdProps } from "$lib/utils";

  interface Props {
    onRetry: () => void;
  }

  const { onRetry }: Props = $props();
</script>

<div
  class="mx-2 flex flex-col items-center justify-center gap-2 rounded-md border p-4 py-4 text-muted-foreground"
  {...testIdProps("teamsQueryError")}
>
  <CircleAlert class="size-6 shrink-0 text-destructive" />
  <p class="text-center text-xs">There was an error loading your circles. Please try again.</p>
  <Button class="h-fit w-fit px-4 py-2" variant="secondary" onclick={onRetry}>Try again</Button>
</div>
