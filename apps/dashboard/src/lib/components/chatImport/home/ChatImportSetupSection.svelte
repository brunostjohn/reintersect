<script lang="ts">
  import type { ChatImportHomeState } from "./chatImportHome.svelte";
  import type { HomeCardView } from "./importStage";
  import Check from "@lucide/svelte/icons/check";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import CircleDashed from "@lucide/svelte/icons/circle-dashed";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import TriangleAlert from "@lucide/svelte/icons/triangle-alert";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { Option } from "effect";
  import { prefersReducedMotion } from "svelte/motion";
  import { MediaQuery } from "svelte/reactivity";
  import { slide } from "svelte/transition";
  import ExportInstructions from "$lib/components/chatImport/handoff/ExportInstructions.svelte";
  import ExportDropZone from "$lib/components/chatImport/upload/ExportDropZone.svelte";
  import { testIdProps } from "$lib/utils";
  import HomeCardDone from "./HomeCardDone.svelte";
  import HomeCardFailed from "./HomeCardFailed.svelte";
  import HomeCardProgress from "./HomeCardProgress.svelte";
  import { homeCardTitle } from "./importStage";

  interface Props {
    home: ChatImportHomeState;
  }

  const { home }: Props = $props();

  const SLIDE_MS = 200;
  const DETAILS_ID = "slack-import-home-details";

  const phone = new MediaQuery("max-width: 639px");

  let expanded = $state(false);

  const row = $derived(home.row);
  const view = $derived(home.view);
  const actions = $derived(home.actions);
  const open = $derived(!phone.current || expanded);
</script>

{#snippet glyph(current: HomeCardView)}
  {#if current.kind === "done"}
    <span
      class="flex size-6 shrink-0 items-center justify-center rounded-full bg-brand-600 text-white"
      aria-hidden="true"
    >
      <Check class="size-3.5" strokeWidth={2.75} />
    </span>
  {:else if current.kind === "failed"}
    <span
      class="flex size-6 shrink-0 items-center justify-center rounded-full bg-destructive/15 text-destructive"
      aria-hidden="true"
    >
      <TriangleAlert class="size-3.5" strokeWidth={2.25} />
    </span>
  {:else if current.kind === "awaitingExport"}
    <span class="flex size-6 shrink-0 items-center justify-center" aria-hidden="true">
      <CircleDashed class="size-5 text-muted-foreground" strokeWidth={1.75} />
    </span>
  {:else}
    <span class="flex size-6 shrink-0 items-center justify-center" aria-hidden="true">
      <LoaderCircle
        class="size-5 animate-spin text-brand-600 motion-reduce:animate-none"
        strokeWidth={2.25}
      />
    </span>
  {/if}
{/snippet}

{#snippet heading(current: HomeCardView)}
  {@render glyph(current)}
  <h3 id="slack-import-home-title" class="min-w-0 truncate text-sm font-medium leading-none">
    {homeCardTitle(current)}
  </h3>
{/snippet}

{#if row && view}
  <section
    class="flex flex-col sm:gap-1 sm:pb-3"
    aria-labelledby="slack-import-home-title"
    {...testIdProps("chatImportHomeCard")}
  >
    {#if phone.current}
      <button
        type="button"
        class="flex h-9 w-full items-center gap-2.5 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        aria-expanded={expanded}
        aria-controls={DETAILS_ID}
        onclick={() => (expanded = !expanded)}
      >
        {@render heading(view)}
        <span class="ml-auto flex size-6 shrink-0 items-center justify-center">
          <ChevronDown
            class={cn(
              "size-4 text-muted-foreground/60 transition-transform duration-200 motion-reduce:transition-none",
              expanded && "rotate-180",
            )}
            aria-hidden="true"
          />
        </span>
      </button>
    {:else}
      <div class="flex items-center gap-2">{@render heading(view)}</div>
    {/if}

    {#if open}
      <div
        id={DETAILS_ID}
        class="flex flex-col gap-3 pb-3 pl-[34px] pt-0.5 sm:pb-0 sm:pl-8 sm:pt-0"
        transition:slide={{
          duration: phone.current && !prefersReducedMotion.current ? SLIDE_MS : 0,
        }}
      >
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
          <HomeCardDone
            {view}
            circles={home.archiveCircles}
            passportEligible={home.passportEligible}
          />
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

        {#if view.kind === "awaitingExport"}
          <button
            type="button"
            class="self-start text-[13px] text-muted-foreground underline-offset-2 transition-colors hover:text-foreground hover:underline disabled:opacity-50"
            disabled={actions.isPending("cancel")}
            onclick={() => actions.cancel(row.id)}
          >
            {m.chat_import_home_skip_history()}
          </button>
        {/if}
      </div>
    {/if}
  </section>
{/if}
