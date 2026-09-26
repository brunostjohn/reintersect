<script lang="ts">
  import type { DeleteFolderTarget } from "./bookmarkDialogState.svelte";
  import { m } from "@reintersect/copy/messages";
  import { buttonVariants, ResponsiveDialog } from "@reintersect/ui";
  import { useCircleBookmarks } from "./useCircleBookmarks.svelte";

  interface Props {
    target: DeleteFolderTarget;
    onDone: () => void;
  }

  const { target, onDone }: Props = $props();

  const bookmarks = useCircleBookmarks(() => ({ teamId: target.teamId }));

  const confirm = () => {
    bookmarks.remove(target.id);
    onDone();
  };
</script>

<ResponsiveDialog.Footer>
  <ResponsiveDialog.Cancel>{m.common_actions_cancel()}</ResponsiveDialog.Cancel>
  <ResponsiveDialog.Action class={buttonVariants({ variant: "destructive" })} onclick={confirm}>
    {m.circles_bookmarks_delete_folder()}
  </ResponsiveDialog.Action>
</ResponsiveDialog.Footer>
