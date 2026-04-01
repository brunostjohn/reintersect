<script lang="ts" module>
  import Download from "@lucide/svelte/icons/download";
  import Link2 from "@lucide/svelte/icons/link-2";

  type ActionTypes = "onDownload" | "onCopyLink";
  type ActionDef = {
    key: ActionTypes;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    icon: any;
    tooltip: string;
    isLink?: boolean;
  };

  const ACTIONS = [
    {
      key: "onDownload",
      icon: Download,
      tooltip: "Download file",
    },
    {
      key: "onCopyLink",
      icon: Link2,
      tooltip: "Copy file link",
      isLink: true,
    },
  ] satisfies ActionDef[];
</script>

<script lang="ts">
  import ActionButton from "$lib/components/tiptap/file/components/ActionButton.svelte";
  import ActionWrapper from "$lib/components/tiptap/file/components/ActionWrapper.svelte";

  type FileActionsProps = {
    [key in ActionTypes]: () => void;
  } & {
    isLink?: boolean;
  };

  const { isLink, ...actions }: FileActionsProps = $props();

  const handleAction = (e: MouseEvent, action: () => void) => {
    e.preventDefault();
    e.stopPropagation();
    action();
  };

  const filteredActions = $derived(ACTIONS.filter((item) => isLink || !item.isLink));
</script>

<ActionWrapper>
  {#each filteredActions as action (action.key)}
    <ActionButton tooltip={action.tooltip} onclick={(e) => handleAction(e, actions[action.key])}>
      <action.icon class="size-4" />
    </ActionButton>
  {/each}
</ActionWrapper>
