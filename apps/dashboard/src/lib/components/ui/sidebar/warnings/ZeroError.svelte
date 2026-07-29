<script lang="ts">
  import CircleAlert from "@lucide/svelte/icons/circle-alert";
  import { Button } from "@reintersect/ui";
  import { useZero } from "$lib/components/zero";

  const z = useZero();

  const retry = () => {
    z.connect();
  };
</script>

<div
  class="flex flex-col gap-2 rounded-md border border-orange-500/30 bg-gradient-to-tr from-background to-orange-500/20 p-4 text-sm"
>
  <div class="flex items-center gap-2">
    <CircleAlert class="size-5 shrink-0 text-orange-600 dark:text-orange-500" />
    <p class="font-medium leading-none">Sync error</p>
  </div>
  <p class="text-sm leading-relaxed text-muted-foreground">
    Something went wrong while syncing. You can keep browsing, but won't be able to make changes
    until we reconnect.
  </p>
  <Button variant="outline" size="sm" class="bg-background/50" onclick={retry}
    >Retry connection</Button
  >
</div>
