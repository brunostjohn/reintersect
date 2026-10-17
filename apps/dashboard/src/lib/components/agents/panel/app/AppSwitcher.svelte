<script lang="ts">
  import type { ConversationApp } from "./types.ts";
  import CheckIcon from "@lucide/svelte/icons/check";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import { m } from "@reintersect/copy/messages";
  import { cn, DropdownContextMenu } from "@reintersect/ui";
  import { AppLogo } from "$lib/components/apps";

  interface Props {
    apps: ReadonlyArray<ConversationApp>;
    selected: ConversationApp;
    onSelect: (appId: string) => void;
  }

  const { apps, selected, onSelect }: Props = $props();

  const IDENTITY_CLASS =
    "flex h-8 min-w-0 max-w-full items-center gap-2 rounded-md px-1.5 text-[13px] font-medium text-foreground";
</script>

{#snippet identity(app: ConversationApp)}
  <AppLogo
    appId={app.appId}
    name={app.name}
    iconAssetId={app.iconAssetId}
    iconTransformedAt={app.iconTransformedAt}
  />
  <span class="min-w-0 truncate">{app.name}</span>
{/snippet}

{#if apps.length > 1}
  <DropdownContextMenu.Root>
    <DropdownContextMenu.Area class="flex min-w-0">
      <DropdownContextMenu.Button>
        {#snippet child({ props })}
          <button
            {...props}
            type="button"
            aria-label={m.agents_panel_app_switch_current({ app: selected.name })}
            class={cn(
              IDENTITY_CLASS,
              "pr-1 outline-none transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-muted/60",
            )}
            data-app-switcher
          >
            {@render identity(selected)}
            <ChevronDown class="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          </button>
        {/snippet}
      </DropdownContextMenu.Button>
    </DropdownContextMenu.Area>
    <DropdownContextMenu.Content
      mobileAccessibleLabel={m.agents_panel_app_switch_label()}
      dropdownAlign="start"
      dropdownSideOffset={6}
      dropdownClass="min-w-56 max-w-80"
    >
      <DropdownContextMenu.RadioGroup value={selected.appId}>
        {#each apps as app (app.appId)}
          <DropdownContextMenu.RadioItem
            value={app.appId}
            class="gap-2"
            onSelect={() => onSelect(app.appId)}
          >
            {#snippet children({ checked })}
              {@render identity(app)}
              <CheckIcon class={cn("ml-auto size-4 shrink-0", !checked && "text-transparent")} />
            {/snippet}
          </DropdownContextMenu.RadioItem>
        {/each}
      </DropdownContextMenu.RadioGroup>
    </DropdownContextMenu.Content>
  </DropdownContextMenu.Root>
{:else}
  <div class={IDENTITY_CLASS}>{@render identity(selected)}</div>
{/if}
