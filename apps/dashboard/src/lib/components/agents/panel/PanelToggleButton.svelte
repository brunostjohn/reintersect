<script lang="ts">
  import type { ConversationPanelState } from "./panelState.svelte";
  import PanelRight from "@lucide/svelte/icons/panel-right";
  import PanelRightClose from "@lucide/svelte/icons/panel-right-close";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, IsPhone, mergeProps, Tooltip } from "@reintersect/ui";
  import Shortcut from "$lib/components/Shortcut.svelte";

  interface Props {
    panel: Pick<ConversationPanelState, "open" | "toggle">;
    class?: string;
    [attribute: `data-${string}`]: string | undefined;
  }

  const { panel, class: className, ...attributes }: Props = $props();

  const isPhone = new IsPhone();
</script>

<Tooltip.Root delayDuration={700}>
  <Tooltip.Trigger>
    {#snippet child({ props })}
      <Button
        {...mergeProps(props, attributes, { onclick: panel.toggle })}
        variant="ghost"
        aria-label={m.agents_panel_toggle()}
        aria-pressed={panel.open}
        class={cn(
          "size-8 shrink-0 rounded-md p-0 text-muted-foreground hover:bg-muted/50 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-0 aria-disabled:opacity-50 aria-disabled:hover:bg-transparent",
          className,
        )}
      >
        {#if panel.open}
          <PanelRightClose class="size-4" />
        {:else}
          <PanelRight class="size-4" />
        {/if}
      </Button>
    {/snippet}
  </Tooltip.Trigger>
  <Tooltip.Content class="flex items-center gap-2">
    <span>{m.agents_panel_toggle()}</span>
    {#if !isPhone.current}
      <Shortcut ctrl keys="`" />
    {/if}
  </Tooltip.Content>
</Tooltip.Root>
