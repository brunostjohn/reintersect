<script lang="ts">
  import type { StoryRows } from "./AppsStoryProvider.svelte";
  import type { AppDetail, AppEnvVar } from "./types";
  import AppEnvVars from "./AppEnvVars.svelte";
  import AppsStoryProvider from "./AppsStoryProvider.svelte";

  interface Props {
    app: AppDetail;
    envVars: StoryRows<ReadonlyArray<AppEnvVar>>;
  }

  const { app, envVars }: Props = $props();
</script>

<AppsStoryProvider {envVars} appId={app.id}>
  <AppEnvVars {app} />
</AppsStoryProvider>
