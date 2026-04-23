<script lang="ts">
  import { Button } from "@reintersect/ui";
  import { openAddMembersDialog } from "./addMembersDialogState.svelte";

  interface Props {
    slug: string;
  }

  const { slug }: Props = $props();
</script>

<Button
  onclick={() => {
    openAddMembersDialog(slug);
  }}
>
  Add members
</Button>
