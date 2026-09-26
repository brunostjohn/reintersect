<script lang="ts">
  import { ResponsiveDialog } from "@reintersect/ui";
  import BookmarkDialogForm from "./BookmarkDialogForm.svelte";
  import { bookmarkDialogCopy } from "./bookmarkDialogForm";
  import { bookmarkDialogState } from "./bookmarkDialogState.svelte";

  const close = () => {
    bookmarkDialogState.open = false;
  };
</script>

<ResponsiveDialog.Root
  variant="alert"
  bind:open={() => bookmarkDialogState.open, (open) => (bookmarkDialogState.open = open)}
  drawerRepositionInputs={false}
>
  <ResponsiveDialog.Content
    class="flex max-h-[90dvh] flex-col gap-0 overflow-clip p-0"
    dialogClass="sm:max-w-md"
    drawerClass="max-h-[92dvh]"
  >
    {#if bookmarkDialogState.teamId && bookmarkDialogState.mode}
      {@const mode = bookmarkDialogState.mode}
      {@const copy = bookmarkDialogCopy(mode)}
      {#key mode}
        <ResponsiveDialog.Header class="shrink-0 p-5 pb-4 text-left">
          <ResponsiveDialog.Title>{copy.title}</ResponsiveDialog.Title>
          {#if copy.description}
            <ResponsiveDialog.Description>{copy.description}</ResponsiveDialog.Description>
          {/if}
        </ResponsiveDialog.Header>
        <BookmarkDialogForm teamId={bookmarkDialogState.teamId} {mode} onDone={close} />
      {/key}
    {/if}
  </ResponsiveDialog.Content>
</ResponsiveDialog.Root>
