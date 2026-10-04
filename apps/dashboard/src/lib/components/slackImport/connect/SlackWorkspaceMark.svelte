<script lang="ts">
  import { Skeleton } from "@reintersect/ui";
  import OrgAvatarWrapper from "@reintersect/ui/components/OrgAvatarWrapper";

  interface Props {
    organizationId: string | null;
    teamName: string | null;
    teamIconUrl: string | null;
  }

  const { organizationId, teamName, teamIconUrl }: Props = $props();
</script>

{#if organizationId}
  <OrgAvatarWrapper
    src={teamIconUrl}
    name={teamName ?? undefined}
    orgId={organizationId}
    class="size-6 shrink-0"
    fallbackClass="text-xs"
  />
{:else}
  <Skeleton class="size-6 shrink-0 rounded-[20%]" />
{/if}
