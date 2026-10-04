<script lang="ts">
  import type { PageProps } from "./$types";
  import { m } from "@reintersect/copy/messages";
  import { queries } from "@reintersect/zero";
  import { goto, replaceState } from "$app/navigation";
  import { page } from "$app/state";
  import ConnectionsPage from "$lib/components/connect/ConnectionsPage.svelte";
  import {
    hasConnectDialog,
    withoutConnectDialog,
  } from "$lib/components/connect/connectDialogLanding";
  import { useZeroQuery } from "$lib/components/zero";
  import { useTitle } from "$lib/hooks";

  const { data }: PageProps = $props();

  const circleQuery = useZeroQuery(() => queries.circles.thisCircle({ circleSlug: data.slug }));
  const external = $derived(circleQuery.current?.external === true);

  let closedRequestHref = $state<string>();
  const connectRequested = $derived(
    hasConnectDialog(page.url) && page.url.href !== closedRequestHref,
  );

  const closeConnectRequest = () => {
    if (!connectRequested) return;

    closedRequestHref = page.url.href;
    replaceState(withoutConnectDialog(page.url), page.state);
  };

  useTitle((titleStore) => {
    titleStore.title = m.connect_settings_page_title();
  });

  $effect(() => {
    if (circleQuery.current === undefined || external) return;

    void goto(`/settings/circle/${data.slug}`, { replaceState: true, state: { ...page.state } });
  });
</script>

{#if external}
  <ConnectionsPage slug={data.slug} {connectRequested} onconnectclose={closeConnectRequest} />
{/if}
