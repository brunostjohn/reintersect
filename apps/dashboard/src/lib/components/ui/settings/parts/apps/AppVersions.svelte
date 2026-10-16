<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import AppGithubTrusts from "./AppGithubTrusts.svelte";
  import AppPage from "./AppPage.svelte";
  import AppVersionList from "./AppVersionList.svelte";

  interface Props {
    appId: string;
  }

  const { appId }: Props = $props();
</script>

<AppPage
  {appId}
  title={m.apps_section_versions_title()}
  description={m.apps_versions_description()}
>
  {#snippet children(app)}
    <AppGithubTrusts {app} />
    <h2 class="mb-2.5 mt-8 text-[13px] font-semibold">{m.apps_versions_heading()}</h2>
    <AppVersionList {app} />
  {/snippet}
</AppPage>
