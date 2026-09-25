<script lang="ts">
  import Unplug from "@lucide/svelte/icons/unplug";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { useAppUpdate } from "$lib/updates";

  const appUpdate = useAppUpdate();

  const refresh = () => {
    void appUpdate.applyUpdate("zero_warning");
  };
</script>

<div
  class="flex flex-col gap-2 rounded-md border border-violet-500/30 bg-gradient-to-tr from-background to-violet-500/20 p-4 text-sm"
>
  <div class="flex items-center gap-2">
    <Unplug class="size-5 shrink-0 text-violet-600 dark:text-violet-400" />
    <p class="font-medium leading-none">{m.sidebar_warnings_zero_closed_title()}</p>
  </div>
  <p class="text-sm leading-relaxed text-muted-foreground">
    {m.sidebar_warnings_zero_closed_description()}
  </p>
  <Button variant="outline" size="sm" class="bg-background/50" onclick={refresh}
    >{m.common_actions_refresh()}</Button
  >
</div>
