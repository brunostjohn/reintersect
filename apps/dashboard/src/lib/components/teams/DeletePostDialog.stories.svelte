<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import DeleteDialogStoryFrame from "./DeleteDialogStoryFrame.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Circles/Delete conversation dialog",
    component: DeleteDialogStoryFrame,
    args: { kind: "conversation", viewerIsAuthor: false },
  });
</script>

<Story name="Author" args={{ viewerIsAuthor: true }} />
<Story name="Admin not author" />
