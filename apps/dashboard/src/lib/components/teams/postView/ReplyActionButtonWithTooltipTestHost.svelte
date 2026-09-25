<!-- i18n-ignore-file: unit test host fixture -->
<script lang="ts">
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import { DropdownContextMenu, mergeProps, Tooltip } from "@reintersect/ui";
  import { createAttachmentKey } from "svelte/attachments";
  import ReplyActionButtonWithTooltip from "$lib/components/teams/postView/ReplyActionButtonWithTooltip.svelte";

  let attachmentReachedButton = $state(false);
  const attachmentProps = {
    [createAttachmentKey()]: () => {
      attachmentReachedButton = true;
    },
  };
</script>

<Tooltip.Provider>
  <DropdownContextMenu.Root>
    <DropdownContextMenu.Area>
      <DropdownContextMenu.Button>
        {#snippet child({ props: dropdownProps })}
          <ReplyActionButtonWithTooltip
            icon={Ellipsis}
            tooltip="More options"
            buttonProps={mergeProps(dropdownProps, attachmentProps)}
          />
        {/snippet}
      </DropdownContextMenu.Button>
    </DropdownContextMenu.Area>
    <DropdownContextMenu.Content onOpenAutoFocus={(event) => event.preventDefault()}>
      <DropdownContextMenu.Item>Menu action</DropdownContextMenu.Item>
    </DropdownContextMenu.Content>
  </DropdownContextMenu.Root>
</Tooltip.Provider>

<span data-testid="attachment-state">{attachmentReachedButton ? "attached" : "detached"}</span>
