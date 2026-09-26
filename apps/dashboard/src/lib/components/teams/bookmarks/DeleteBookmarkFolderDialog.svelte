<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { ResponsiveDialog } from "@reintersect/ui";
  import { deleteFolderDescription } from "./bookmarkDialogForm";
  import { deleteFolderDialogState } from "./bookmarkDialogState.svelte";
  import DeleteBookmarkFolderFooter from "./DeleteBookmarkFolderFooter.svelte";

  const close = () => {
    deleteFolderDialogState.open = false;
  };
</script>

<ResponsiveDialog.Root
  variant="alert"
  bind:open={() => deleteFolderDialogState.open, (open) => (deleteFolderDialogState.open = open)}
>
  <ResponsiveDialog.Content dialogClass="sm:max-w-md">
    {#if deleteFolderDialogState.target}
      {@const target = deleteFolderDialogState.target}
      <ResponsiveDialog.Header>
        <ResponsiveDialog.Title>{m.circles_bookmarks_delete_folder_title()}</ResponsiveDialog.Title>
        <ResponsiveDialog.Description>
          {deleteFolderDescription({ name: target.name, count: target.count })}
        </ResponsiveDialog.Description>
      </ResponsiveDialog.Header>
      {#key target}
        <DeleteBookmarkFolderFooter {target} onDone={close} />
      {/key}
    {/if}
  </ResponsiveDialog.Content>
</ResponsiveDialog.Root>
