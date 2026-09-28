<script lang="ts">
  import type { SlackImportHomeState } from "./slackImportHome.svelte";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import MessagesSquare from "@lucide/svelte/icons/messages-square";
  import X from "@lucide/svelte/icons/x";
  import { m } from "@reintersect/copy/messages";
  import { DropdownContextMenu } from "@reintersect/ui";
  import { Option } from "effect";
  import ExportInstructions from "$lib/components/slackImport/handoff/ExportInstructions.svelte";
  import ExportDropZone from "$lib/components/slackImport/upload/ExportDropZone.svelte";
  import { testIdProps } from "$lib/utils";
  import HomeCardDone from "./HomeCardDone.svelte";
  import HomeCardFailed from "./HomeCardFailed.svelte";
  import HomeCardProgress from "./HomeCardProgress.svelte";
  import { homeCardTitle, isTerminalView } from "./importStage";

  interface Props {
    home: SlackImportHomeState;
    standalone: boolean;
  }

  const { home, standalone }: Props = $props();

  const actions = $derived(home.actions);

  let menuOpen = $state(false);

  const row = $derived(home.row);
  const view = $derived(standalone ? home.view : null);
</script>

{#if row && view}
  <section
    class="flex flex-col gap-4 rounded-xl border border-border/70 p-4 sm:p-5"
    aria-labelledby="slack-import-home-title"
    {...testIdProps("slackImportHomeCard")}
  >
    <header class="flex items-center justify-between gap-4">
      <div class="flex min-w-0 items-center gap-2.5">
        {#if row.slackTeamIconUrl}
          <img
            src={row.slackTeamIconUrl}
            alt=""
            class="size-5 shrink-0 rounded-[5px] border border-border/70 object-cover"
            width="20"
            height="20"
          >
        {:else}
          <MessagesSquare class="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
        {/if}
        <h2
          id="slack-import-home-title"
          class="truncate text-base font-semibold leading-tight tracking-[-0.01em]"
        >
          {homeCardTitle(view)}
        </h2>
      </div>

      {#if isTerminalView(view)}
        <button
          type="button"
          class="-mr-1.5 inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
          aria-label={m.slack_import_home_dismiss_label()}
          disabled={actions.isPending("dismiss")}
          onclick={() => actions.dismiss(row.id)}
        >
          <X class="size-4" aria-hidden="true" />
        </button>
      {:else}
        <DropdownContextMenu.Root bind:dropdownOpen={menuOpen}>
          <DropdownContextMenu.Area class="flex">
            <DropdownContextMenu.Button>
              {#snippet child({ props })}
                <button
                  {...props}
                  type="button"
                  class="-mr-1.5 inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                  aria-label={m.slack_import_home_menu_label()}
                >
                  <Ellipsis class="size-4" aria-hidden="true" />
                </button>
              {/snippet}
            </DropdownContextMenu.Button>
          </DropdownContextMenu.Area>
          <DropdownContextMenu.Content
            mobileAccessibleLabel={m.slack_import_home_menu_label()}
            dropdownClass="min-w-40"
          >
            <DropdownContextMenu.Item
              disabled={actions.isPending("cancel")}
              onSelect={() => actions.cancel(row.id)}
            >
              {m.slack_import_home_skip_history()}
            </DropdownContextMenu.Item>
          </DropdownContextMenu.Content>
        </DropdownContextMenu.Root>
      {/if}
    </header>

    {#if view.kind === "awaitingExport"}
      <ExportInstructions slackTeamDomain={row.slackTeamDomain} windowDays={row.windowDays} />
      <ExportDropZone importId={row.id} compact />
    {:else if view.kind === "uploading"}
      <ExportDropZone importId={row.id} compact />
    {:else if view.kind === "done"}
      <HomeCardDone {view} circles={home.archiveCircles} />
    {:else if view.kind === "failed"}
      <HomeCardFailed
        {view}
        needsReconnect={Option.contains(actions.retryNeedsReconnect, row.id)}
        retrying={actions.isPending("retry")}
        startingOver={actions.isPending("startOver")}
        onRetry={() => actions.retry(row.id)}
        onStartOver={() => home.startOver(row)}
      />
    {:else}
      <HomeCardProgress {view} />
    {/if}
  </section>
{/if}
