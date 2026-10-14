<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { queries } from "@reintersect/zero";
  import { useCircleConnection } from "$lib/components/connect/circleConnection.svelte";
  import CircleSettingsPage from "$lib/components/ui/settings/parts/circle/CircleSettingsPage.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { useCirclePermissions } from "$lib/hooks";
  import CircleStatusesPanel from "./CircleStatusesPanel.svelte";

  interface Props {
    slug: string;
  }

  const { slug }: Props = $props();

  const circleQuery = useZeroQuery(() => queries.circles.findBySlug({ teamSlug: slug }));
  const circlePermissions = useCirclePermissions(() => ({ slug }));

  const circle = $derived(
    !circleQuery.stale && circleQuery.current?.slug === slug ? circleQuery.current : undefined,
  );
  const circleConnection = useCircleConnection(() => circle?.id);
  const canManage = $derived(circlePermissions.hasRole(["owner", "admin"]));
  const canEdit = $derived(circlePermissions.member !== undefined && circleConnection.writable);
</script>

<CircleSettingsPage
  {slug}
  title={m.circle_chat_settings_statuses_title()}
  description={m.circle_chat_settings_statuses_description()}
>
  {#if circle}
    <CircleStatusesPanel teamId={circle.id} teamSlug={circle.slug} {canManage} {canEdit} />
  {/if}
</CircleSettingsPage>
