<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { queries } from "@reintersect/zero";
  import ChatRosterSections from "$lib/components/connect/roster/ChatRosterSections.svelte";
  import { MembersTable } from "$lib/components/teams/membersTable";
  import { useZeroQuery } from "$lib/components/zero";
  import CircleSettingsPage from "./CircleSettingsPage.svelte";

  interface Props {
    slug: string;
  }

  const { slug }: Props = $props();

  const circleQuery = useZeroQuery(() => queries.circles.findBySlug({ teamSlug: slug }));
  const teamId = $derived(
    !circleQuery.stale && circleQuery.current?.slug === slug ? circleQuery.current.id : undefined,
  );
</script>

<CircleSettingsPage
  {slug}
  title={m.common_labels_members()}
  description={m.settings_circle_members_description()}
>
  <MembersTable {slug} />
  {#if teamId}
    <ChatRosterSections {teamId} class="mt-12" />
  {/if}
</CircleSettingsPage>
