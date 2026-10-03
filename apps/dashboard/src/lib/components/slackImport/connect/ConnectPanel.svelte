<script lang="ts">
  import type { Snippet } from "svelte";
  import type { ConnectView } from "$lib/components/slackImport/types";
  import TriangleAlert from "@lucide/svelte/icons/triangle-alert";
  import {
    CONNECT_EXPORT_HINT,
    CONNECT_EXPORT_LINK,
    CONNECT_EXPORT_QUESTION,
    CONNECT_FAILURE_LINES,
    CONNECT_OAUTH_LINK,
    CONNECT_REDIRECTING,
    connectedLine,
  } from "$lib/components/slackImport/copy";
  import ReadScopeList from "./ReadScopeList.svelte";
  import SlackWorkspaceMark from "./SlackWorkspaceMark.svelte";
  import SnapshotWorking from "./SnapshotWorking.svelte";

  interface Props {
    view: ConnectView;
    busy?: boolean;
    onUploadInstead: () => void;
    onConnectInstead: () => void;
    exportZone?: Snippet<[string]>;
  }

  const { view, busy = false, onUploadInstead, onConnectInstead, exportZone }: Props = $props();

  const linkClass =
    "rounded-sm text-muted-foreground underline decoration-muted-foreground/50 underline-offset-4 transition-colors hover:text-foreground hover:decoration-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50";
</script>

{#if view.kind === "working"}
  <SnapshotWorking
    organizationId={view.organizationId}
    teamName={view.teamName}
    teamIconUrl={view.teamIconUrl}
    channelCount={view.channelCount}
    personCount={view.personCount}
    proposalStatus={view.proposalStatus}
    source={view.source}
    activitySwept={view.activitySwept}
  />
{:else if view.kind === "connected"}
  <p class="flex items-center gap-2 rounded-xl border border-border/70 px-4 py-4 text-sm sm:px-5">
    <SlackWorkspaceMark
      organizationId={view.organizationId}
      teamName={view.teamName}
      teamIconUrl={view.teamIconUrl}
    />
    <span class="min-w-0">{connectedLine(view.teamName)}</span>
  </p>
{:else if view.kind === "export"}
  <div class="flex flex-col gap-4">
    <p class="text-pretty text-[13px] leading-5 text-muted-foreground">{CONNECT_EXPORT_HINT}</p>
    {@render exportZone?.(view.importId)}
    <p class="text-center text-[13px] leading-5">
      <button type="button" class={linkClass} disabled={busy} onclick={onConnectInstead}>
        {CONNECT_OAUTH_LINK}
      </button>
    </p>
  </div>
{:else}
  <div class="flex flex-col gap-4">
    {#if view.kind === "failed"}
      <div
        class="flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/5 px-4 py-3 sm:px-5"
        role="alert"
      >
        <TriangleAlert
          class="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400"
          aria-hidden="true"
        />
        <p class="text-pretty text-[13px] leading-5 text-amber-700 dark:text-amber-300">
          {CONNECT_FAILURE_LINES[view.failure]}
        </p>
      </div>
    {/if}

    <ReadScopeList />

    {#if view.kind === "redirecting"}
      <p class="text-center text-[13px] text-muted-foreground" role="status">
        {CONNECT_REDIRECTING}
      </p>
    {:else}
      <p class="text-center text-[13px] leading-5 text-muted-foreground">
        {CONNECT_EXPORT_QUESTION}
        <button type="button" class={linkClass} disabled={busy} onclick={onUploadInstead}>
          {CONNECT_EXPORT_LINK}
        </button>
      </p>
    {/if}
  </div>
{/if}
