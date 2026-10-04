<script lang="ts">
  import type { ViewCircle } from "./types";
  import { m } from "@reintersect/copy/messages";
  import * as Breadcrumb from "@reintersect/ui/components/Breadcrumb";
  import Skeleton from "@reintersect/ui/components/Skeleton";
  import ConnectPeerLogo from "./ConnectPeerLogo.svelte";

  interface Props {
    circle: ViewCircle | undefined;
    circleFailed?: boolean;
    title: string | null | undefined;
    homeHref: string;
  }

  const { circle, circleFailed = false, title, homeHref }: Props = $props();
</script>

<div class="flex min-h-10 items-center" data-testid="connect-viewer-breadcrumb">
  <Breadcrumb.Root class="min-w-0 flex-1 overflow-hidden">
    <Breadcrumb.List class="flex-nowrap overflow-hidden">
      <Breadcrumb.Item class="shrink-0">
        {#if circle}
          <Breadcrumb.Link href={homeHref} class="flex items-center gap-1.5">
            <ConnectPeerLogo
              id={circle.connectionId}
              organizationId={circle.hostOrganizationId}
              name={circle.hostWorkspaceName}
              avatarUrl={circle.hostWorkspaceLogoUrl}
              class="size-4"
              fallbackClass="text-[7px]"
            />
            <span class="max-w-[40vw] truncate sm:max-w-60">{circle.hostWorkspaceName}</span>
          </Breadcrumb.Link>
        {:else if circleFailed}
          <Breadcrumb.Link href={homeHref} class="max-w-[40vw] truncate sm:max-w-60">
            {m.connect_viewer_back_to_conversations()}
          </Breadcrumb.Link>
        {:else}
          <Skeleton class="h-4 w-28" />
        {/if}
      </Breadcrumb.Item>
      {#if title !== null}
        <Breadcrumb.Separator class="shrink-0" />
        <Breadcrumb.Item class="min-w-0 flex-1">
          {#if title === undefined}
            <Skeleton class="h-4 w-48 max-w-full" />
          {:else}
            <Breadcrumb.Page class="block min-w-0 truncate">{title}</Breadcrumb.Page>
          {/if}
        </Breadcrumb.Item>
      {/if}
    </Breadcrumb.List>
  </Breadcrumb.Root>
</div>
