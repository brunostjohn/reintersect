<script lang="ts">
  import type { Snippet } from "svelte";
  import type { ViewCircle, ViewerResourceSource, ViewerStartForm } from "./types";
  import ViewerBreadcrumb from "./ViewerBreadcrumb.svelte";
  import ViewerCircleHeader from "./ViewerCircleHeader.svelte";
  import ViewerContentScope from "./ViewerContentScope.svelte";
  import ViewerConversionBanner from "./ViewerConversionBanner.svelte";
  import ViewerDisconnectedBanner from "./ViewerDisconnectedBanner.svelte";
  import ViewerHeaderSkeleton from "./ViewerHeaderSkeleton.svelte";
  import { isArchived } from "./viewerIdentity";

  interface Props {
    backendUrl: string;
    circle: ViewCircle | undefined;
    circleFailed?: boolean;
    resources?: ReadonlyArray<ViewerResourceSource>;
    variant: "circle" | "conversation";
    title?: string | null;
    homeHref: string;
    start: ViewerStartForm;
    navigate: (path: string) => Promise<void>;
    onError?: (error: unknown) => void;
    children: Snippet;
  }

  const {
    backendUrl,
    circle,
    circleFailed = false,
    resources = [],
    variant,
    title,
    homeHref,
    start,
    navigate,
    onError,
    children,
  }: Props = $props();

  const archived = $derived(circle !== undefined && isArchived(circle));
</script>

<ViewerContentScope {backendUrl} {resources} {homeHref} {circle} {navigate} {onError}>
  <div class="flex flex-col gap-6" data-testid="connect-viewer">
    <div class="flex flex-col gap-4" data-testid="connect-viewer-masthead">
      {#if circle && archived}
        <ViewerDisconnectedBanner endedAt={circle.endedAt} />
      {:else if circle}
        <ViewerConversionBanner workspace={circle.hostWorkspaceName} {start} />
      {/if}

      {#if variant === "conversation"}
        <ViewerBreadcrumb {circle} {circleFailed} {title} {homeHref} />
      {:else if circle}
        <ViewerCircleHeader {circle} />
      {:else}
        <ViewerHeaderSkeleton />
      {/if}
    </div>

    <div class="flex min-w-0 flex-col">
      {@render children()}
    </div>
  </div>
</ViewerContentScope>
