<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import AppDeliveriesPanel from "./AppDeliveriesPanel.svelte";
  import AppPage from "./AppPage.svelte";

  interface Props {
    appId: string;
  }

  const { appId }: Props = $props();
</script>

<AppPage
  {appId}
  title={m.apps_section_deliveries_title()}
  description={m.apps_deliveries_description()}
>
  {#snippet children(app)}
    <AppDeliveriesPanel {app} />
  {/snippet}
</AppPage>
