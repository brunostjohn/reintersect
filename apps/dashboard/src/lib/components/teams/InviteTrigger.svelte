<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { useCircleMembersPrefetchIntent } from "$lib/prefetches/useCircleMembersPrefetchIntent.svelte";
  import { openAddMembersDialog } from "./addMembersDialogState.svelte";

  interface Props {
    class?: string;
    disabled?: boolean;
    slug: string;
  }

  const { class: className, disabled = false, slug }: Props = $props();

  const memberPrefetchIntent = useCircleMembersPrefetchIntent(() => slug);
</script>

<Button
  class={className}
  {disabled}
  {@attach memberPrefetchIntent.attach}
  onclick={() => {
    openAddMembersDialog(slug);
  }}
>
  {m.circles_actions_add_members()}
</Button>
