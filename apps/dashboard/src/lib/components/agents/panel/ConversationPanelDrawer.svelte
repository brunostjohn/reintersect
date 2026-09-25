<script lang="ts">
  import type { Snippet } from "svelte";
  import type { Attachment } from "svelte/attachments";
  import type { ConversationCore } from "$lib/components/agents/conversation";
  import type { ConversationPanelState } from "./panelState.svelte";
  import type { PanelTabRow } from "./types.ts";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import { m } from "@reintersect/copy/messages";
  import { Button, Drawer, KeyboardInset } from "@reintersect/ui";
  import { MOBILE_ACTION_CLASS } from "$lib/components/mobileTopbar";
  import NewTabMenu from "./NewTabMenu.svelte";
  import PanelEmptyState from "./PanelEmptyState.svelte";
  import PanelErrorState from "./PanelErrorState.svelte";
  import PanelTabHost from "./PanelTabHost.svelte";
  import PanelTabStrip from "./PanelTabStrip.svelte";

  interface Props {
    core: Pick<ConversationCore, "conversationId" | "canWrite">;
    panel: ConversationPanelState;
    title: string;
    renderTab?: Snippet<[PanelTabRow, boolean]>;
  }

  const { core, panel, title, renderTab }: Props = $props();

  const keyboardInset = new KeyboardInset();

  const isEmpty = $derived(panel.tabsState === "ready" && panel.tabs.length === 0);

  let parking = $state<HTMLDivElement>();
  let tabHost = $state<HTMLDivElement>();

  const adoptTabHost: Attachment<HTMLDivElement> = (slot) => {
    const host = tabHost;
    const park = parking;

    if (host === undefined || park === undefined) return;

    slot.append(host);

    return () => park.append(host);
  };
</script>

<div bind:this={parking} hidden>
  <div bind:this={tabHost} class="absolute inset-0">
    <PanelTabHost {core} {panel} {renderTab} />
  </div>
</div>

<Drawer.Root bind:open={panel.open} fixed repositionInputs={false} shouldScaleBackground={false}>
  <Drawer.Content
    hideHandle
    class="mt-0 h-dvh max-h-dvh rounded-none border-0 bg-background"
    style="padding-bottom: {keyboardInset.current}px"
  >
    <header class="flex h-12 shrink-0 items-center gap-1 px-1">
      <Button
        variant="ghost"
        aria-label={m.agents_panel_close()}
        class="size-10 shrink-0 rounded-full p-0 text-foreground [-webkit-tap-highlight-color:transparent] hover:bg-transparent active:bg-muted"
        onclick={() => panel.setOpen(false)}
      >
        <ChevronDown class="size-4" />
      </Button>
      <Drawer.Title class="min-w-0 flex-1 truncate text-sm font-medium text-foreground">
        {title}
      </Drawer.Title>
      <NewTabMenu {core} {panel} class={MOBILE_ACTION_CLASS} />
    </header>
    {#if !isEmpty}
      <PanelTabStrip {core} {panel} reorderable={false} withNewTab={false} />
    {/if}
    <div class="relative min-h-0 flex-1" data-vaul-no-drag>
      {#if panel.tabsState === "error"}
        <PanelErrorState onRetry={panel.retry} />
      {:else if isEmpty}
        <PanelEmptyState {core} {panel} />
      {/if}
      <div class="contents" {@attach adoptTabHost}></div>
    </div>
  </Drawer.Content>
</Drawer.Root>
