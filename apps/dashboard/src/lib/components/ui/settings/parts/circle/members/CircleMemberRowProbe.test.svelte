<script lang="ts">
  import type { MemberStatusSource } from "$lib/components/ui/settings/parts/members/types";

  interface Props {
    memberId: string;
    status?: MemberStatusSource | null;
  }

  const { memberId, status = null }: Props = $props();
</script>

<div data-member-row={memberId} data-status={status?.customStatusEmoji ?? ""}></div>
