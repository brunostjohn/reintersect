<script lang="ts" module>
  import ClipboardCopy from "@lucide/svelte/icons/clipboard-copy";
  import Download from "@lucide/svelte/icons/download";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import Link2 from "@lucide/svelte/icons/link-2";
  import Scaling from "@lucide/svelte/icons/scaling";

  const ACTIONS = [
    {
      key: "onView",
      icon: Scaling,
      tooltip: "View image",
    },
    {
      key: "onDownload",
      icon: Download,
      tooltip: "Download image",
    },
    {
      key: "onCopy",
      icon: ClipboardCopy,
      tooltip: "Copy image to clipboard",
    },
    {
      key: "onCopyLink",
      icon: Link2,
      tooltip: "Copy image link",
      isLink: true,
    },
  ] as Array<{
    key: "onView" | "onDownload" | "onCopy" | "onCopyLink";
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    icon: any;
    tooltip: string;
    isLink?: boolean;
  }>;
</script>

<script lang="ts">
  import ActionButton from "$lib/components/tiptap/image/components/ActionButton.svelte";
  import ActionWrapper from "$lib/components/tiptap/image/components/ActionWrapper.svelte";
  import { Dropdown } from "$lib/components/ui";
  import { cn } from "$lib/utils";

  interface ImageActionsProps {
    shouldMerge?: boolean;
    isLink?: boolean;
    onView?: () => void;
    onDownload?: () => void;
    onCopy?: () => void;
    onCopyLink?: () => void;
  }

  const { shouldMerge, isLink, ...actions }: ImageActionsProps = $props();

  let isOpen = $state(false);

  const handleAction = (e: MouseEvent, action: (() => void) | undefined) => {
    e.preventDefault();
    e.stopPropagation();
    action?.();
  };

  const filteredActions = $derived(ACTIONS.filter((item) => isLink || !item.isLink));
</script>

<ActionWrapper class={cn({ "opacity-100": isOpen })}>
  {#if shouldMerge}
    <Dropdown.Root bind:open={isOpen}>
      <Dropdown.Trigger>
        {#snippet child({ props })}
          <ActionButton {...props} tooltip="Open menu"> <Ellipsis class="size-4" /> </ActionButton>
        {/snippet}
      </Dropdown.Trigger>
      <Dropdown.Content class="w-56" align="end">
        {#each filteredActions as action (action.key)}
          <Dropdown.Item onclick={(e) => handleAction(e, actions[action.key])}>
            <div class="flex flex-row items-center gap-2">
              <action.icon class="size-4" />
              <span>{action.tooltip}</span>
            </div>
          </Dropdown.Item>
        {/each}
      </Dropdown.Content>
    </Dropdown.Root>
  {:else}
    {#each filteredActions as action (action.key)}
      <ActionButton tooltip={action.tooltip} onclick={(e) => handleAction(e, actions[action.key])}>
        <action.icon class="size-4" />
      </ActionButton>
    {/each}
  {/if}
</ActionWrapper>
