<script lang="ts">
  import type { ConversationCore } from "$lib/components/agents/conversation";
  import type { ConversationPanelState } from "./panelState.svelte";
  import { m } from "@reintersect/copy/messages";
  import { IsPhone, Tooltip } from "@reintersect/ui";
  import Shortcut from "$lib/components/Shortcut.svelte";
  import { PANEL_TAB_KIND_LIST } from "./tabKinds.ts";

  interface Props {
    core: Pick<ConversationCore, "canWrite">;
    panel: Pick<ConversationPanelState, "addTab">;
  }

  const { core, panel }: Props = $props();

  const isPhone = new IsPhone();

  const rowClass =
    "flex h-11 w-full items-center gap-3 rounded-lg bg-muted/40 px-3 text-sm text-foreground transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background active:bg-muted/70 aria-disabled:cursor-not-allowed aria-disabled:opacity-50 aria-disabled:hover:bg-muted/40 aria-disabled:active:bg-muted/40";
</script>

<div class="flex h-full items-center justify-center px-4">
  <div class="flex w-full max-w-md flex-col gap-2">
    {#each PANEL_TAB_KIND_LIST as kind (kind.kind)}
      {@const locked = kind.requiresWrite && !core.canWrite}
      {#snippet row(props: Record<string, unknown>)}
        <button
          {...props}
          type="button"
          class={rowClass}
          aria-disabled={locked ? "true" : undefined}
          onclick={() => {
            if (!locked) panel.addTab(kind.kind);
          }}
        >
          <kind.icon class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span class="truncate">{kind.label}</span>
          {#if !isPhone.current}
            <span class="ml-auto rounded-md bg-muted/70 px-2 py-0.5">
              <Shortcut
                ctrl={kind.shortcut.ctrl}
                shift={kind.shortcut.shift}
                keys={kind.shortcut.keys}
                class="bg-transparent p-0"
              />
            </span>
          {/if}
        </button>
      {/snippet}
      {#if locked}
        <Tooltip.Root delayDuration={700}>
          <Tooltip.Trigger>
            {#snippet child({ props })}
              {@render row(props)}
            {/snippet}
          </Tooltip.Trigger>
          <Tooltip.Content>
            {m.agents_panel_locked_tooltip({ kind: kind.label.toLowerCase() })}
          </Tooltip.Content>
        </Tooltip.Root>
      {:else}
        {@render row({})}
      {/if}
    {/each}
  </div>
</div>
