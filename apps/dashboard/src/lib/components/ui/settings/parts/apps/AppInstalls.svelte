<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import AppInstallsPanel from "./AppInstallsPanel.svelte";
  import AppPage from "./AppPage.svelte";

  interface Props {
    appId: string;
  }

  const { appId }: Props = $props();
</script>

<AppPage
  {appId}
  title={m.apps_section_installs_title()}
  description={m.apps_installs_description()}
>
  {#snippet children(app)}
    <AppInstallsPanel {app} />
  {/snippet}
</AppPage>
