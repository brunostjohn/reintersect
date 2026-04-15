<script lang="ts" module>
  import { Download, Link2 } from "@lucide/svelte/icons";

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
      tooltips: {
        running: "Downloading...",
        completed: "Downloaded!",
        idle: "Download file",
        toast: "File downloaded",
      },
    },
    {
      key: "onCopyLink",
      icon: Link2,
      tooltips: {
        running: "Copying link...",
        completed: "Link copied!",
        idle: "Copy file link",
        toast: "Link copied to clipboard",
      },
      isLink: true,
    },
  ] satisfies ActionDef[];
</script>

<script lang="ts">
  import ActionWrapper from "./ActionWrapper.svelte";
  import AsyncActionButton from "./AsyncActionButton.svelte";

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
  let hovered = $state(false);
</script>

<ActionWrapper onmouseenter={() => (hovered = true)} onmouseleave={() => (hovered = false)}>
  {#each filteredActions as action (action.key)}
    <AsyncActionButton action={actions[action.key]} tooltips={action.tooltips} visible={hovered}>
      <action.icon class="size-4" />
    </AsyncActionButton>
  {/each}
</ActionWrapper>
