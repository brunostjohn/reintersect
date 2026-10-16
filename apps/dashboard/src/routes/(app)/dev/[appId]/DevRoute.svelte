<script lang="ts">
  import Lock from "@lucide/svelte/icons/lock";
  import Terminal from "@lucide/svelte/icons/terminal";
  import TriangleAlert from "@lucide/svelte/icons/triangle-alert";
  import { m } from "@reintersect/copy/messages";
  import { queries } from "@reintersect/zero";
  import { Option } from "effect";
  import { useIntegrationsFlag } from "$lib/components/apps/useIntegrationsFlag.svelte";
  import { integrationManifestOf } from "$lib/components/editor/adapters/integrationManifest";
  import { useAppMembers } from "$lib/components/ui/settings/parts/apps/useAppMembers.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { useTitle } from "$lib/hooks";
  import DevAppView from "./DevAppView.svelte";
  import DevNotice from "./DevNotice.svelte";
  import { playgroundTabOf } from "./playgroundTabs";
  import { playgroundVersionOptions } from "./playgroundVersions";

  interface Props {
    appId: string;
    versionId?: string;
    tab?: string;
  }

  const { appId, versionId, tab }: Props = $props();

  const flag = useIntegrationsFlag();
  const installs = useZeroQuery(() => (flag.enabled ? queries.appInstalls.mine({}) : undefined));
  const appQuery = useZeroQuery(() => (flag.enabled ? queries.apps.byId({ appId }) : undefined));
  const members = useAppMembers();
  const install = $derived(installs.current?.find((row) => row.appId === appId && row.app));
  const manifest = $derived(integrationManifestOf(install?.version?.manifest));
  const versions = $derived(
    playgroundVersionOptions({
      versions: appQuery.current?.versions ?? [],
      members: members.current,
      currentVersionId: install?.versionId,
    }),
  );

  useTitle((titleStore) => {
    if (install?.app) titleStore.title = m.apps_playground_page_title({ app: install.app.name });
  });
</script>

<div class="mx-auto flex w-full max-w-5xl flex-col px-4 pb-16 pt-8 sm:px-6">
  {#if flag.state === "disabled"}
    <DevNotice
      icon={Lock}
      title={m.apps_playground_unavailable_title()}
      body={m.apps_playground_unavailable_body()}
    />
  {:else if flag.state === "enabled"}
    {#if install?.app && install.version && Option.isSome(manifest)}
      <DevAppView
        app={install.app}
        installId={install.id}
        version={{ id: install.versionId, number: install.version.number }}
        {versions}
        linkedVersionId={versionId}
        linkedTab={playgroundTabOf(tab)}
        manifest={manifest.value}
      />
    {:else if install?.app && install.version}
      <DevNotice
        icon={TriangleAlert}
        title={m.apps_playground_manifest_unreadable_title()}
        body={m.apps_playground_manifest_unreadable_body()}
        devCommand
      />
    {:else if installs.error}
      <DevNotice
        icon={TriangleAlert}
        title={m.apps_playground_load_failed_title()}
        body={m.apps_playground_load_failed_body()}
      />
    {:else if installs.incomplete}
      <p class="sr-only" role="status">{m.apps_playground_loading()}</p>
    {:else}
      <DevNotice
        icon={Terminal}
        title={m.apps_playground_no_install_title()}
        body={m.apps_playground_no_install_body()}
        devCommand
      />
    {/if}
  {/if}
</div>
