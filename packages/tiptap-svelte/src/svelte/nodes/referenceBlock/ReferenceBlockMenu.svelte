<script lang="ts">
  import type { ConnectorReference } from "#svelte/nodes/externalReference/useConnectorReference.svelte.ts";
  import type { ReferenceBlockAction } from "./types";
  import Copy from "@lucide/svelte/icons/copy";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import Link2 from "@lucide/svelte/icons/link-2";
  import RectangleHorizontal from "@lucide/svelte/icons/rectangle-horizontal";
  import RefreshCw from "@lucide/svelte/icons/refresh-cw";
  import Trash2 from "@lucide/svelte/icons/trash-2";
  import { m } from "@reintersect/copy/messages";
  import Button from "@reintersect/ui/components/Button";
  import * as DropdownContextMenu from "@reintersect/ui/components/DropdownContextMenu";
  import { cn } from "@reintersect/ui/utils";
  import { useReferenceCooldown } from "#svelte/nodes/externalReference/useReferenceCooldown.svelte.ts";

  interface Props {
    reference: ConnectorReference;
    onAction?: (action: ReferenceBlockAction) => void;
    triggerClass?: string;
  }

  const { reference, onAction, triggerClass }: Props = $props();

  const cooldown = useReferenceCooldown(() => reference.error);
  let menuOpen = $state(false);
</script>

<DropdownContextMenu.Root bind:dropdownOpen={menuOpen}>
  <DropdownContextMenu.Area class="relative z-10 flex" shouldOpen={() => false}>
    <DropdownContextMenu.Button>
      {#snippet child({ props })}
        <Button
          {...props}
          variant="ghost"
          class={cn("-mr-1.5 size-7 shrink-0 p-0 text-muted-foreground", triggerClass)}
          aria-label={m.editor_references_block_options_label()}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
        >
          <Ellipsis class="size-4" aria-hidden="true" />
        </Button>
      {/snippet}
    </DropdownContextMenu.Button>
  </DropdownContextMenu.Area>
  <DropdownContextMenu.Content mobileAccessibleLabel="Block options" dropdownSideOffset={4}>
    <DropdownContextMenu.Item onSelect={() => onAction?.("chip")}>
      <RectangleHorizontal class="mr-2 size-4" aria-hidden="true" />
      <span>{m.editor_references_show_as_chip()}</span>
    </DropdownContextMenu.Item>
    <DropdownContextMenu.Item onSelect={() => onAction?.("link")}>
      <Link2 class="mr-2 size-4" aria-hidden="true" />
      <span>{m.editor_references_show_as_link()}</span>
    </DropdownContextMenu.Item>
    <DropdownContextMenu.Item disabled={cooldown.active} onSelect={() => onAction?.("refresh")}>
      <RefreshCw class="mr-2 size-4" aria-hidden="true" />
      <span>{m.common_actions_refresh()}</span>
    </DropdownContextMenu.Item>
    <DropdownContextMenu.Item onSelect={() => onAction?.("copy")}>
      <Copy class="mr-2 size-4" aria-hidden="true" />
      <span>{m.common_actions_copy_link()}</span>
    </DropdownContextMenu.Item>
    <DropdownContextMenu.Separator />
    <DropdownContextMenu.Item destructive onSelect={() => onAction?.("remove")}>
      <Trash2 class="mr-2 size-4" aria-hidden="true" />
      <span>{m.common_actions_remove()}</span>
    </DropdownContextMenu.Item>
  </DropdownContextMenu.Content>
</DropdownContextMenu.Root>
