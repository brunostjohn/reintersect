<script lang="ts">
  import { Button } from "@reintersect/ui";
  import { openAddMembersDialog } from "./addMembersDialogState.svelte";

  interface Props {
    class?: string;
    disabled?: boolean;
    slug: string;
  }

  const { class: className, disabled = false, slug }: Props = $props();
</script>

<Button
  class={className}
  {disabled}
  onclick={() => {
    openAddMembersDialog(slug);
  }}
>
  Add members
</Button>
