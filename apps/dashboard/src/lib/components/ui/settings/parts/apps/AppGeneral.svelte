<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import AppDetailsForm from "./AppDetailsForm.svelte";
  import AppPage from "./AppPage.svelte";
  import AppRedirectUris from "./AppRedirectUris.svelte";

  interface Props {
    appId: string;
  }

  const { appId }: Props = $props();
</script>

<AppPage {appId} title={m.apps_section_general_title()} description={m.apps_general_description()}>
  {#snippet children(app)}
    {#key app.id}
      <AppDetailsForm {app} />
    {/key}
    <div class="mt-6">
      <AppRedirectUris {app} />
    </div>
  {/snippet}
</AppPage>
