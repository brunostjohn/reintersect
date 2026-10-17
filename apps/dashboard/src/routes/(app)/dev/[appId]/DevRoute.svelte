<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { queries } from "@reintersect/zero";
  import {
    DevAppNotices,
    DevAppView,
    PlaygroundData,
    playgroundTabOf,
    playgroundVersionOptions,
  } from "$lib/components/apps/playground";
  import { useIntegrationsFlag } from "$lib/components/apps/useIntegrationsFlag.svelte";
  import { useAppMembers } from "$lib/components/ui/settings/parts/apps/useAppMembers.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { useTitle } from "$lib/hooks";

  interface Props {
    appId: string;
    versionId?: string;
    tab?: string;
  }

  const { appId, versionId, tab }: Props = $props();

  const flag = useIntegrationsFlag();
  const playground = new PlaygroundData({ appId: () => appId });
  const appQuery = useZeroQuery(() => (flag.enabled ? queries.apps.byId({ appId }) : undefined));
  const members = useAppMembers();
  const versions = $derived(
    playgroundVersionOptions({
      versions: appQuery.current?.versions ?? [],
      members: members.current,
      currentVersionId: playground.view?.version.id,
    }),
  );

  useTitle((titleStore) => {
    if (playground.app) {
      titleStore.title = m.apps_playground_page_title({ app: playground.app.name });
    }
  });
</script>

<div class="mx-auto flex w-full max-w-5xl flex-col px-4 pb-16 pt-8 sm:px-6">
  {#if playground.view}
    <DevAppView
      app={playground.view.app}
      installId={playground.view.installId}
      version={playground.view.version}
      {versions}
      linkedVersionId={versionId}
      linkedTab={playgroundTabOf(tab)}
      manifest={playground.view.manifest}
    />
  {:else}
    <DevAppNotices status={playground.status} />
  {/if}
</div>
