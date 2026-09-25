<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import DeleteDialogStoryFrame from "$lib/components/teams/DeleteDialogStoryFrame.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Circles/Delete reply dialog",
    component: DeleteDialogStoryFrame,
    args: { kind: "reply", viewerIsAuthor: false },
  });
</script>

<Story name="Author" args={{ viewerIsAuthor: true }} />
<Story name="Admin not author" />
