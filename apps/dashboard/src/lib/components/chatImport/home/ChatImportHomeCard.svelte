<script lang="ts">
  import type { ChatImportHomeState } from "./chatImportHome.svelte";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import MessagesSquare from "@lucide/svelte/icons/messages-square";
  import X from "@lucide/svelte/icons/x";
  import { m } from "@reintersect/copy/messages";
  import { DropdownContextMenu } from "@reintersect/ui";
  import { Option } from "effect";
  import ExportInstructions from "$lib/components/chatImport/handoff/ExportInstructions.svelte";
  import ExportDropZone from "$lib/components/chatImport/upload/ExportDropZone.svelte";
  import { testIdProps } from "$lib/utils";
  import HomeCardDone from "./HomeCardDone.svelte";
  import HomeCardFailed from "./HomeCardFailed.svelte";
  import HomeCardProgress from "./HomeCardProgress.svelte";
  import { HOME_CARD_LABELS } from "./homeCopy";
  import { homeCardTitle, isTerminalView } from "./importStage";

  interface Props {
    home: ChatImportHomeState;
    standalone: boolean;
  }

  const { home, standalone }: Props = $props();

  const actions = $derived(home.actions);

  let menuOpen = $state(false);

  const row = $derived(home.row);
  const view = $derived(standalone ? home.view : null);
  const labels = $derived(row ? HOME_CARD_LABELS[row.provider] : null);
</script>

{#if row && view && labels}
  <section
    class="flex flex-col gap-4 rounded-xl border border-border/70 p-4 sm:p-5"
    aria-labelledby="slack-import-home-title"
    {...testIdProps("chatImportHomeCard")}
  >
    <header class="flex items-center justify-between gap-4">
      <div class="flex min-w-0 items-center gap-2.5">
        {#if row.sourceWorkspaceIconUrl}
          <img
            src={row.sourceWorkspaceIconUrl}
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
          aria-label={labels.dismiss}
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
                  aria-label={labels.menu}
                >
                  <Ellipsis class="size-4" aria-hidden="true" />
                </button>
              {/snippet}
            </DropdownContextMenu.Button>
          </DropdownContextMenu.Area>
          <DropdownContextMenu.Content mobileAccessibleLabel={labels.menu} dropdownClass="min-w-40">
            <DropdownContextMenu.Item
              disabled={actions.isPending("cancel")}
              onSelect={() => actions.cancel(row.id)}
            >
              {m.chat_import_home_skip_history()}
            </DropdownContextMenu.Item>
          </DropdownContextMenu.Content>
        </DropdownContextMenu.Root>
      {/if}
    </header>

    {#if view.kind === "awaitingExport"}
      {#if row.provider === "slack"}
        <ExportInstructions
          sourceWorkspaceDomain={row.sourceWorkspaceDomain}
          windowDays={row.windowDays}
        />
      {/if}
      <ExportDropZone importId={row.id} compact />
    {:else if view.kind === "uploading"}
      <ExportDropZone importId={row.id} compact />
    {:else if view.kind === "done"}
      <HomeCardDone {view} circles={home.archiveCircles} passportEligible={home.passportEligible} />
    {:else if view.kind === "failed"}
      <HomeCardFailed
        {view}
        needsReconnect={Option.contains(actions.retryNeedsReconnect, row.id)}
        retrying={actions.isPending("retry")}
        startingOver={actions.isPending("startOver")}
        onRetry={() => actions.retry(row.id)}
        onStartOver={() => home.startOver(row)}
        addingBot={actions.isPending("reconnectDiscord")}
        onAddBot={() => home.addBotAgain(row)}
        onUploadExport={() => home.uploadNewExport(row)}
      />
    {:else}
      <HomeCardProgress {view} />
    {/if}
  </section>
{/if}
