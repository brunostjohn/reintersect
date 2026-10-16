<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import AppEnvVars from "./AppEnvVars.svelte";
  import AppPage from "./AppPage.svelte";

  interface Props {
    appId: string;
  }

  const { appId }: Props = $props();
</script>

<AppPage {appId} title={m.apps_section_environment_title()} description={m.apps_env_description()}>
  {#snippet children(app)}
    <AppEnvVars {app} />
  {/snippet}
</AppPage>
