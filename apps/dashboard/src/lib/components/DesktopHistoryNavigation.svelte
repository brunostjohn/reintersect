<script lang="ts">
  import ChevronLeft from "@lucide/svelte/icons/chevron-left";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import { m } from "@reintersect/copy/messages";
  import { Button, Tooltip } from "@reintersect/ui";
  import { createHotkey, formatForDisplay } from "@tanstack/svelte-hotkeys";
  import DesktopRecentPostsMenu from "$lib/components/DesktopRecentPostsMenu.svelte";
  import { useHistoryNavigation } from "$lib/hooks";
  import { useSidebarLayout } from "$lib/preferences";

  const navigation = useHistoryNavigation();
  const sidebarLayout = useSidebarLayout();

  const goBack = () => history.back();
  const goForward = () => history.forward();

  createHotkey("Mod+[", goBack);
  createHotkey("Mod+]", goForward);

  const handleMouseNavigation = (event: MouseEvent) => {
    if (event.button === 3) {
      event.preventDefault();
      goBack();
    } else if (event.button === 4) {
      event.preventDefault();
      goForward();
    }
  };

  const handleBackClick = () => {
    if (navigation.canGoBack) goBack();
  };

  const handleForwardClick = () => {
    if (navigation.canGoForward) goForward();
  };
</script>

<svelte:window onmouseup={handleMouseNavigation} />

<div
  class="pointer-events-none fixed left-0 top-[0.125rem] z-40 flex h-8 items-center justify-end px-2 not-selectable"
  style:width="{sidebarLayout.displayWidth}px"
>
  <div class="pointer-events-auto flex items-center gap-0.5 desktop:no-drag">
    <DesktopRecentPostsMenu />

    <Tooltip.Root delayDuration={500}>
      <Tooltip.Trigger>
        {#snippet child({ props })}
          <Button
            {...props}
            variant="ghost"
            size="icon"
            class="size-7 text-muted-foreground desktop:hover:bg-muted-foreground/25 aria-disabled:cursor-default aria-disabled:opacity-50 aria-disabled:hover:bg-transparent aria-disabled:hover:text-muted-foreground desktop:aria-disabled:hover:bg-transparent"
            aria-label={m.common_actions_go_back()}
            aria-disabled={!navigation.canGoBack}
            onclick={handleBackClick}
          >
            <ChevronLeft class="size-4" />
          </Button>
        {/snippet}
      </Tooltip.Trigger>
      <Tooltip.Content class="flex items-center gap-2">
        <span>{m.common_actions_go_back()}</span>
        <span class="text-xs text-muted-foreground">{formatForDisplay("Mod+[")}</span>
      </Tooltip.Content>
    </Tooltip.Root>

    <Tooltip.Root delayDuration={500}>
      <Tooltip.Trigger>
        {#snippet child({ props })}
          <Button
            {...props}
            variant="ghost"
            size="icon"
            class="size-7 text-muted-foreground desktop:hover:bg-muted-foreground/25 aria-disabled:cursor-default aria-disabled:opacity-50 aria-disabled:hover:bg-transparent aria-disabled:hover:text-muted-foreground desktop:aria-disabled:hover:bg-transparent"
            aria-label={m.sidebar_chrome_history_go_forward()}
            aria-disabled={!navigation.canGoForward}
            onclick={handleForwardClick}
          >
            <ChevronRight class="size-4" />
          </Button>
        {/snippet}
      </Tooltip.Trigger>
      <Tooltip.Content class="flex items-center gap-2">
        <span>{m.sidebar_chrome_history_go_forward()}</span>
        <span class="text-xs text-muted-foreground">{formatForDisplay("Mod+]")}</span>
      </Tooltip.Content>
    </Tooltip.Root>
  </div>
</div>
