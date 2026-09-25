<script lang="ts">
  import type { ConversationCore } from "$lib/components/agents/conversation";
  import type { ConversationPanelState } from "./panelState.svelte";
  import Plus from "@lucide/svelte/icons/plus";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, DropdownContextMenu, IsPhone, mergeProps, Tooltip } from "@reintersect/ui";
  import Shortcut from "$lib/components/Shortcut.svelte";
  import { PANEL_TAB_KIND_LIST } from "./tabKinds.ts";

  interface Props {
    core: Pick<ConversationCore, "canWrite">;
    panel: ConversationPanelState;
    class?: string;
  }

  const { core, panel, class: className }: Props = $props();

  const isPhone = new IsPhone();

  const kinds = $derived(
    PANEL_TAB_KIND_LIST.filter((kind) => !kind.requiresWrite || core.canWrite),
  );
  const triggerClass = $derived(
    cn(
      "size-8 shrink-0 rounded-md p-0 text-muted-foreground hover:bg-muted/50 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-0",
      className,
    ),
  );
</script>

{#if kinds.length > 0}
  <DropdownContextMenu.Root>
    <DropdownContextMenu.Area>
      <DropdownContextMenu.Button>
        {#snippet child({ props: dropdownProps })}
          <Tooltip.Root delayDuration={700}>
            <Tooltip.Trigger id={dropdownProps.id}>
              {#snippet child({ props: tooltipProps })}
                <Button
                  {...mergeProps(tooltipProps, dropdownProps)}
                  variant="ghost"
                  aria-label={m.agents_panel_new_tab()}
                  class={triggerClass}
                >
                  <Plus class="size-4" />
                </Button>
              {/snippet}
            </Tooltip.Trigger>
            <Tooltip.Content>{m.agents_panel_new_tab()}</Tooltip.Content>
          </Tooltip.Root>
        {/snippet}
      </DropdownContextMenu.Button>
    </DropdownContextMenu.Area>
    <DropdownContextMenu.Content
      mobileAccessibleLabel={m.agents_panel_new_tab()}
      dropdownAlign="end"
      dropdownSideOffset={6}
    >
      {#each kinds as kind (kind.kind)}
        <DropdownContextMenu.Item
          disabled={!panel.canAddTerminal}
          onSelect={() => panel.addTab(kind.kind)}
        >
          <kind.icon class="mr-2 size-4" />
          <span>{kind.label}</span>
          {#if !isPhone.current}
            <DropdownContextMenu.Shortcut class="pl-6">
              <Shortcut
                ctrl={kind.shortcut.ctrl}
                shift={kind.shortcut.shift}
                keys={kind.shortcut.keys}
              />
            </DropdownContextMenu.Shortcut>
          {/if}
        </DropdownContextMenu.Item>
      {/each}
    </DropdownContextMenu.Content>
  </DropdownContextMenu.Root>
{/if}
