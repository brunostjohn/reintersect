<script lang="ts" module>
  import Download from "@lucide/svelte/icons/download";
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
  ] as const;
</script>

<script lang="ts">
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import { cn, Dropdown } from "@reintersect/ui";
  import ActionButton from "./ActionButton.svelte";
  import ActionWrapper from "./ActionWrapper.svelte";

  interface ImageActionsProps {
    shouldMerge?: boolean;
    onView?: () => void;
    onDownload?: () => void;
  }

  const { shouldMerge, ...actions }: ImageActionsProps = $props();

  let isOpen = $state(false);

  const handleAction = (e: MouseEvent, action: (() => void) | undefined) => {
    e.preventDefault();
    e.stopPropagation();
    action?.();
  };

  const filteredActions = $derived(ACTIONS.filter((item) => actions[item.key]));
</script>

<ActionWrapper class={cn("hidden md:flex", { "opacity-100": isOpen })}>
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
