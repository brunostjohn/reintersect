<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import AppPage from "./AppPage.svelte";
  import AppRuntimeLogsPanel from "./AppRuntimeLogsPanel.svelte";

  interface Props {
    appId: string;
  }

  const { appId }: Props = $props();
</script>

<AppPage {appId} title={m.apps_section_logs_title()} description={m.apps_logs_description()}>
  {#snippet children(app)}
    <AppRuntimeLogsPanel {app} />
  {/snippet}
</AppPage>
