<script module lang="ts">
  import type { DiscordExportFailure } from "$lib/components/chatImport/discord/types";

  const FILE_ROW_FAILURES: ReadonlyArray<DiscordExportFailure> = ["markdownRendered", "invalid"];
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import type { DiscordConnectView } from "$lib/components/chatImport/discord/types";
  import TriangleAlert from "@lucide/svelte/icons/triangle-alert";
  import { m } from "@reintersect/copy/messages";
  import { Array } from "effect";
  import SlackWorkspaceMark from "$lib/components/chatImport/connect/SlackWorkspaceMark.svelte";
  import {
    DISCORD_EXPORT_FAILURE_LINES,
    discordConnectedLine,
    discordConnectFailureLine,
  } from "$lib/components/chatImport/discord/discordCopy";
  import DiscordExportGuide from "./DiscordExportGuide.svelte";
  import DiscordScopeList from "./DiscordScopeList.svelte";
  import DiscordSnapshotWorking from "./DiscordSnapshotWorking.svelte";
  import ExportFlagText from "./ExportFlagText.svelte";

  interface Props {
    view: DiscordConnectView;
    busy?: boolean;
    onUploadInstead: () => void;
    onConnectInstead: () => void;
    exportZone?: Snippet<[string]>;
  }

  const { view, busy = false, onUploadInstead, onConnectInstead, exportZone }: Props = $props();

  const alert = $derived.by(() => {
    if (view.kind === "failed") return discordConnectFailureLine(view);
    if (
      view.kind === "export" &&
      view.failure &&
      !Array.contains(FILE_ROW_FAILURES, view.failure)
    ) {
      return DISCORD_EXPORT_FAILURE_LINES[view.failure];
    }

    return undefined;
  });

  const linkClass =
    "rounded-sm text-muted-foreground underline decoration-muted-foreground/50 underline-offset-4 transition-colors hover:text-foreground hover:decoration-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50";
</script>

{#snippet failureNotice(line: string)}
  <div
    class="flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/5 px-4 py-3 sm:px-5"
    role="alert"
  >
    <TriangleAlert
      class="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400"
      aria-hidden="true"
    />
    <p class="text-pretty text-[13px] leading-5 text-amber-700 dark:text-amber-300">
      <ExportFlagText text={line} />
    </p>
  </div>
{/snippet}

{#if view.kind === "working"}
  <DiscordSnapshotWorking
    server={view.server}
    channelCount={view.channelCount}
    forumCount={view.forumCount}
    personCount={view.personCount}
    proposalStatus={view.proposalStatus}
  />
{:else if view.kind === "connected"}
  <p class="flex items-center gap-2 rounded-xl border border-border/70 px-4 py-4 text-sm sm:px-5">
    <SlackWorkspaceMark
      organizationId={view.server.organizationId}
      teamName={view.server.name}
      teamIconUrl={view.server.iconUrl}
    />
    <span class="min-w-0">{discordConnectedLine(view.server.name)}</span>
  </p>
{:else if view.kind === "export"}
  <div class="flex flex-col gap-4">
    {#if alert}
      {@render failureNotice(alert)}
    {/if}
    <DiscordExportGuide />
    {@render exportZone?.(view.importId)}
    <p class="text-center text-[13px] leading-5">
      <button type="button" class={linkClass} disabled={busy} onclick={onConnectInstead}>
        {m.chat_import_discord_connect_bot_link()}
      </button>
    </p>
  </div>
{:else}
  <div class="flex flex-col gap-4">
    {#if alert}
      {@render failureNotice(alert)}
    {/if}

    <DiscordScopeList />

    <p class="text-pretty text-[13px] leading-5 text-muted-foreground">
      {m.chat_import_discord_connect_administrator_line()}
    </p>

    {#if view.kind === "redirecting"}
      <p class="text-center text-[13px] text-muted-foreground" role="status">
        {m.chat_import_discord_connect_redirecting()}
      </p>
    {:else}
      <p class="text-center text-[13px] leading-5">
        <button type="button" class={linkClass} disabled={busy} onclick={onUploadInstead}>
          {m.chat_import_discord_connect_export_link()}
        </button>
      </p>
    {/if}
  </div>
{/if}
