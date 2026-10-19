<script lang="ts">
  import type { connectIdentity } from "@reintersect/connect-svelte/connectIdentity";
  import CircleHeaderIdentityCore from "@reintersect/connect-svelte/components/CircleHeaderIdentity";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";

  interface Props {
    slug: string;
    emoji: string;
    name: string;
    external: boolean;
    connection: ReturnType<typeof connectIdentity> | undefined;
    connectionSettled: boolean;
    canManage: boolean;
    sectionLabel?: string | null;
    rosterCount?: number;
    compactConnection?: boolean;
    class?: string;
  }

  const { canManage, ...identity }: Props = $props();

  const connectionsHref = $derived(resolve(`/settings/circle/${identity.slug}/connections`));

  const openConnections = (event: MouseEvent) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;

    event.preventDefault();
    void goto(connectionsHref, { state: { settingsReturnMeToUrl: page.url.pathname } });
  };
</script>

<CircleHeaderIdentityCore
  {...identity}
  manageHref={canManage ? connectionsHref : undefined}
  onmanage={openConnections}
/>
