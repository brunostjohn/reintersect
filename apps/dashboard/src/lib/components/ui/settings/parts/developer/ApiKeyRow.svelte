<script lang="ts">
  import type { ApiKeyAction, ApiKeyTableRow } from "./types";
  import CircleOff from "@lucide/svelte/icons/circle-off";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import KeyRound from "@lucide/svelte/icons/key-round";
  import Trash2 from "@lucide/svelte/icons/trash-2";
  import { QUALIFIER_CHIP_CLASS } from "@reintersect/connect-svelte/metaChip";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, DropdownContextMenu } from "@reintersect/ui";

  interface Props {
    apiKey: ApiKeyTableRow;
    divided: boolean;
    onaction: (action: ApiKeyAction, apiKey: ApiKeyTableRow) => void;
  }

  const { apiKey, divided, onaction }: Props = $props();

  const active = $derived(apiKey.status === "Active");
  const accessLabel = $derived(
    apiKey.access === "readWrite" ? m.common_labels_read_and_write() : m.common_labels_read_only(),
  );
  const statusLabel = $derived(
    apiKey.status === "Expired" ? m.common_status_expired() : m.common_status_revoked(),
  );
</script>

<li
  class={cn("@container/api-key-row", divided && "border-t border-border/70")}
  data-api-key-row={apiKey.id}
>
  <DropdownContextMenu.Root>
    <DropdownContextMenu.Area>
      <div class="flex items-center gap-3 px-4 py-3 @sm:px-5">
        <span
          class="flex size-8 shrink-0 items-center justify-center rounded-md border border-border/70 text-muted-foreground"
          aria-hidden="true"
        >
          <KeyRound class="size-4" />
        </span>

        <div class="flex min-w-0 flex-1 flex-col gap-0.5">
          <p class="flex min-w-0 items-center gap-1.5">
            <span
              class={cn(
                "min-w-0 truncate text-sm font-medium",
                !active && "text-muted-foreground",
              )}
            >
              {apiKey.name}
            </span>
            {#if !active}
              <span class={cn(QUALIFIER_CHIP_CLASS, "shrink-0")}>{statusLabel}</span>
            {/if}
          </p>
          <p
            class="flex min-w-0 items-center gap-1.5 overflow-hidden text-[13px] text-muted-foreground"
          >
            <code class="shrink-0 font-mono text-[12px]">{apiKey.maskedKey}</code>
            <span class="shrink-0" aria-hidden="true">·</span>
            <span class="shrink-0 whitespace-nowrap">{accessLabel}</span>
            <span class="hidden shrink-0 @[26rem]/api-key-row:inline" aria-hidden="true">·</span>
            <span class="hidden min-w-0 truncate @[26rem]/api-key-row:inline">
              {apiKey.lastUsed}
            </span>
            {#if apiKey.expires}
              <span class="hidden shrink-0 @[34rem]/api-key-row:inline" aria-hidden="true">·</span>
              <span class="hidden min-w-0 truncate @[34rem]/api-key-row:inline">
                {apiKey.expires}
              </span>
            {/if}
          </p>
        </div>

        <DropdownContextMenu.Button>
          {#snippet child({ props })}
            <Button
              {...props}
              variant="ghost"
              size="icon"
              class="size-8 shrink-0 text-muted-foreground"
              aria-label={m.common_a11y_actions_for({ name: apiKey.name })}
            >
              <Ellipsis class="size-4" />
            </Button>
          {/snippet}
        </DropdownContextMenu.Button>
      </div>
    </DropdownContextMenu.Area>

    <DropdownContextMenu.Content dropdownAlign="end" mobileAccessibleLabel={apiKey.name}>
      {#if active}
        <DropdownContextMenu.Item
          destructive
          deferSelectUntilClosed
          onSelect={() => onaction("revoke", apiKey)}
        >
          <CircleOff class="mr-2 size-4" />
          <span>{m.settings_user_api_keys_revoke_key()}</span>
        </DropdownContextMenu.Item>
      {:else}
        <DropdownContextMenu.Item
          destructive
          deferSelectUntilClosed
          onSelect={() => onaction("delete", apiKey)}
        >
          <Trash2 class="mr-2 size-4" />
          <span>{m.settings_user_api_keys_delete_key()}</span>
        </DropdownContextMenu.Item>
      {/if}
    </DropdownContextMenu.Content>
  </DropdownContextMenu.Root>
</li>
