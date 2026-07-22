<script lang="ts">
  import { MembersTable } from "$lib/components/teams/membersTable";
  import CircleSettingsPage from "./CircleSettingsPage.svelte";

  interface Props {
    slug: string;
  }

  const { slug }: Props = $props();
</script>

<CircleSettingsPage
  {slug}
  title="Members"
  description="Manage this circle's members and their roles."
>
  <MembersTable {slug} />
</CircleSettingsPage>
