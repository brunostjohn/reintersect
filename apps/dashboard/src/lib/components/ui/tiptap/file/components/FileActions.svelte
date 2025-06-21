<script lang="ts" module>
  import { Download, Link2 } from "@reintersect/ui/icons";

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
  import ActionWrapper from "./ActionWrapper.svelte";
  import ActionButton from "./ActionButton.svelte";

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
