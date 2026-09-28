<script module lang="ts">
  import type { HomeCardView } from "./importStage";
  import { m } from "@reintersect/copy/messages";
  import {
    importFailureLine,
    OPEN_SETTINGS_CTA,
    RETRY_IMPORT_CTA,
    RETRY_RECONNECT_LINE,
    START_OVER_CTA,
  } from "$lib/components/slackImport/copy";

  export type HomeCardFailedView = Extract<HomeCardView, { readonly kind: "failed" }>;

  const keptLine = (messages: number) =>
    messages > 0
      ? m.slack_import_failed_kept_messages({ count: messages })
      : m.slack_import_failed_nothing_lost();
</script>

<script lang="ts">
  import { Button } from "@reintersect/ui";
  import { resolve } from "$app/paths";

  interface Props {
    view: HomeCardFailedView;
    needsReconnect: boolean;
    retrying: boolean;
    startingOver: boolean;
    onRetry: () => void;
    onStartOver: () => void;
  }

  const { view, needsReconnect, retrying, startingOver, onRetry, onStartOver }: Props = $props();
</script>

<div class="flex flex-col gap-4">
  <div class="flex flex-col gap-1 text-[13px] leading-5" role="alert">
    <p class="text-pretty">{importFailureLine({ stage: view.stage, code: view.code })}</p>
    <p class="text-pretty text-muted-foreground tabular-nums">{keptLine(view.messages)}</p>
  </div>

  {#if needsReconnect}
    <div class="flex flex-col items-start gap-3">
      <p class="text-pretty text-[13px] leading-5" role="status">{RETRY_RECONNECT_LINE}</p>
      <div class="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          class="h-8 rounded-md bg-brand-600 text-[13px] text-white hover:bg-brand-700"
          disabled={startingOver}
          aria-busy={startingOver}
          onclick={onStartOver}
        >
          {START_OVER_CTA}
        </Button>
        <Button
          href={resolve("/settings/workspace")}
          variant="outline"
          size="sm"
          class="h-8 rounded-md text-[13px]"
        >
          {OPEN_SETTINGS_CTA}
        </Button>
      </div>
    </div>
  {:else}
    <div>
      <Button
        size="sm"
        class="h-8 rounded-md bg-brand-600 text-[13px] text-white hover:bg-brand-700"
        disabled={retrying}
        aria-busy={retrying}
        onclick={onRetry}
      >
        {RETRY_IMPORT_CTA}
      </Button>
    </div>
  {/if}
</div>
