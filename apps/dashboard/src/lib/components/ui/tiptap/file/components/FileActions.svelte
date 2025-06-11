<script lang="ts" module>
  import { Download, Link2 } from "@reintersect/ui/icons";

  const ACTIONS = [
    {
      key: "onDownload",
      icon: Download,
      tooltip: "Download file",
    },
    // {
    //   key: "onCopy",
    //   icon: ClipboardCopy,
    //   tooltip: "Copy file to clipboard",
    // },
    {
      key: "onCopyLink",
      icon: Link2,
      tooltip: "Copy file link",
      isLink: true,
    },
  ] as Array<{
    key: "onDownload" /** | "onCopy" */ | "onCopyLink";
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    icon: any;
    tooltip: string;
    isLink?: boolean;
  }>;
</script>

<script lang="ts">
  import ActionWrapper from "./ActionWrapper.svelte";
  import ActionButton from "./ActionButton.svelte";

  interface FileActionsProps {
    isLink?: boolean;
    onDownload?: () => void;
    onCopy?: () => void;
    onCopyLink?: () => void;
  }

  const { isLink, ...actions }: FileActionsProps = $props();

  const handleAction = (e: MouseEvent, action: (() => void) | undefined) => {
    e.preventDefault();
    e.stopPropagation();
    action?.();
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
