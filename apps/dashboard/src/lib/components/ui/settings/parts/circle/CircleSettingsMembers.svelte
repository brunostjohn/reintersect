<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { MembersTable } from "$lib/components/teams/membersTable";
  import CircleSettingsPage from "./CircleSettingsPage.svelte";

  interface Props {
    slug: string;
  }

  const { slug }: Props = $props();
</script>

<CircleSettingsPage
  {slug}
  title={m.common_labels_members()}
  description={m.settings_circle_members_description()}
>
  <MembersTable {slug} />
</CircleSettingsPage>
