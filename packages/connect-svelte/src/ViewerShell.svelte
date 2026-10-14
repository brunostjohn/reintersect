<script lang="ts">
  import type { Snippet } from "svelte";
  import type { ViewCircle, ViewerChatTabs, ViewerResourceSource, ViewerStartForm } from "./types";
  import { cn } from "@reintersect/ui/utils";
  import ViewerBreadcrumb from "./ViewerBreadcrumb.svelte";
  import ViewerCircleBar from "./ViewerCircleBar.svelte";
  import ViewerCircleHeader from "./ViewerCircleHeader.svelte";
  import ViewerContentScope from "./ViewerContentScope.svelte";
  import ViewerConversionBanner from "./ViewerConversionBanner.svelte";
  import ViewerDisconnectedBanner from "./ViewerDisconnectedBanner.svelte";
  import ViewerHeaderSkeleton from "./ViewerHeaderSkeleton.svelte";
  import ViewerTabs from "./ViewerTabs.svelte";
  import { VIEWER_COLUMN_CLASS } from "./viewerChatLayout";
  import { isArchived } from "./viewerIdentity";

  interface Props {
    backendUrl: string;
    circle: ViewCircle | undefined;
    circleFailed?: boolean;
    resources?: ReadonlyArray<ViewerResourceSource>;
    variant: "circle" | "conversation" | "chat";
    tabs?: ViewerChatTabs;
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
    tabs,
    title,
    homeHref,
    start,
    navigate,
    onError,
    children,
  }: Props = $props();

  const archived = $derived(circle !== undefined && isArchived(circle));
</script>

{#snippet statusStrip()}
  {#if circle && archived}
    <ViewerDisconnectedBanner endedAt={circle.endedAt} />
  {:else if circle}
    <ViewerConversionBanner workspace={circle.hostWorkspaceName} {start} />
  {/if}
{/snippet}

<ViewerContentScope {backendUrl} {resources} {homeHref} {circle} {navigate} {onError}>
  {#if variant === "chat"}
    <div class="flex min-h-0 flex-1 flex-col" data-testid="connect-viewer">
      <div
        class={cn(VIEWER_COLUMN_CLASS, "flex shrink-0 flex-col gap-3")}
        data-testid="connect-viewer-masthead"
      >
        {@render statusStrip()}

        {#if circle}
          <ViewerCircleBar {circle} {tabs} />
        {/if}
      </div>

      <div class="flex min-h-0 min-w-0 flex-1 flex-col">
        {@render children()}
      </div>
    </div>
  {:else}
    <div class="flex flex-col gap-6" data-testid="connect-viewer">
      <div class="flex flex-col gap-4" data-testid="connect-viewer-masthead">
        {@render statusStrip()}

        {#if variant === "conversation"}
          <ViewerBreadcrumb {circle} {circleFailed} {title} {homeHref} />
        {:else if circle}
          <ViewerCircleHeader {circle} />
        {:else}
          <ViewerHeaderSkeleton />
        {/if}

        {#if tabs && variant === "circle"}
          <ViewerTabs {tabs} class="pl-2 sm:pl-3" />
        {/if}
      </div>

      <div class="flex min-w-0 flex-col">
        {@render children()}
      </div>
    </div>
  {/if}
</ViewerContentScope>
