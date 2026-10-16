<script lang="ts">
  import type { AppBuilderApp, PublishRequestView } from "./types";
  import BanIcon from "@lucide/svelte/icons/ban";
  import CircleArrowUpIcon from "@lucide/svelte/icons/circle-arrow-up";
  import CircleCheckIcon from "@lucide/svelte/icons/circle-check";
  import Clock3Icon from "@lucide/svelte/icons/clock-3";
  import RotateCcwIcon from "@lucide/svelte/icons/rotate-ccw";
  import TriangleAlertIcon from "@lucide/svelte/icons/triangle-alert";
  import { m } from "@reintersect/copy/messages";
  import { Button, Skeleton } from "@reintersect/ui";
  import { AppLogo } from "$lib/components/apps";
  import { publishStatusLine } from "./appBuilderParts";

  interface Props {
    app: AppBuilderApp;
    versionNumber: number;
    accessLine: string;
    view: PublishRequestView;
    reviewHref: string;
    onRetry: () => void;
  }

  const { app, versionNumber, accessLine, view, reviewHref, onRetry }: Props = $props();

  const titleId = $props.id();
</script>

<section
  aria-labelledby={titleId}
  class="bg-muted/40 flex flex-col gap-2.5 rounded-xl p-3 text-[13px] leading-[1.4]"
>
  <header class="flex items-center gap-2.5">
    <AppLogo appId={app.appId} name={app.name} iconAssetId={app.iconAssetId} />
    <div class="flex min-w-0 flex-1 flex-col">
      <p id={titleId} class="text-foreground truncate text-sm leading-5 font-medium">
        {app.name}
      </p>
      <p class="text-muted-foreground text-xs tabular-nums">
        {m.agent_approvals_app_publish_version({ version: versionNumber })}
      </p>
    </div>
  </header>

  <p class="text-foreground/90 text-pretty break-words">{accessLine}</p>

  <footer class="flex min-h-8 flex-wrap items-center justify-between gap-x-3 gap-y-2">
    {#if view._tag === "loading"}
      <Skeleton class="h-4 w-44 max-w-full rounded-md" />
    {:else if view._tag === "failed"}
      <p class="text-muted-foreground flex min-w-0 items-center gap-1.5 text-pretty">
        <TriangleAlertIcon class="size-3.5 shrink-0" aria-hidden="true" />
        {m.agent_approvals_app_publish_status_failed()}
      </p>
      <Button variant="ghost" size="sm" class="h-8 rounded-full" onclick={onRetry}>
        <RotateCcwIcon aria-hidden="true" />
        {m.common_actions_retry()}
      </Button>
    {:else if view._tag === "hidden"}
      <p class="text-muted-foreground text-pretty">
        {m.agent_approvals_app_publish_status_hidden()}
      </p>
    {:else}
      {@const { status, canDecide } = view.request}
      <p class="text-muted-foreground flex min-w-0 items-center gap-1.5">
        {#if status === "approved"}
          <CircleCheckIcon class="text-success size-3.5 shrink-0" aria-hidden="true" />
        {:else if status === "declined"}
          <BanIcon class="size-3.5 shrink-0" aria-hidden="true" />
        {:else if status === "superseded"}
          <CircleArrowUpIcon class="size-3.5 shrink-0" aria-hidden="true" />
        {:else}
          <Clock3Icon class="size-3.5 shrink-0" aria-hidden="true" />
        {/if}
        <span class="min-w-0 text-pretty">{publishStatusLine(view.request)}</span>
      </p>
      {#if canDecide}
        <Button size="sm" class="ms-auto h-8 rounded-full" href={reviewHref}>
          {m.agent_approvals_app_publish_review()}
        </Button>
      {/if}
    {/if}
  </footer>
</section>
