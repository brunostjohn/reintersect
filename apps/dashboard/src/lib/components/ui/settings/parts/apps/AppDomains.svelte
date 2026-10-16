<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import AppDomainsPanel from "./AppDomainsPanel.svelte";
  import AppPage from "./AppPage.svelte";

  interface Props {
    appId: string;
  }

  const { appId }: Props = $props();
</script>

<AppPage {appId} title={m.apps_section_domains_title()} description={m.apps_domains_description()}>
  {#snippet children(app)}
    <AppDomainsPanel {app} />
  {/snippet}
</AppPage>
