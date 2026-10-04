<script module lang="ts">
  import type { HomeCardView } from "./importStage";
  import {
    ADD_BOT_AGAIN_CTA,
    CONNECT_SLACK_AGAIN_CTA,
    importFailureDetail,
    importFailureLine,
    importFailureRecovery,
    OPEN_SETTINGS_CTA,
    RETRY_IMPORT_CTA,
    RETRY_RECONNECT_LINES,
    START_OVER_CTA,
    UPLOAD_NEW_EXPORT_CTA,
  } from "$lib/components/chatImport/failureCopy";

  export type HomeCardFailedView = Extract<HomeCardView, { readonly kind: "failed" }>;
</script>

<script lang="ts">
  import { Button } from "@reintersect/ui";
  import { resolve } from "$app/paths";
  import ExportFlagText from "$lib/components/chatImport/discord/connect/ExportFlagText.svelte";

  interface Props {
    view: HomeCardFailedView;
    needsReconnect: boolean;
    retrying: boolean;
    startingOver: boolean;
    onRetry: () => void;
    onStartOver: () => void;
    addingBot?: boolean;
    onAddBot?: () => void;
    onUploadExport?: () => void;
  }

  const {
    view,
    needsReconnect,
    retrying,
    startingOver,
    onRetry,
    onStartOver,
    addingBot = false,
    onAddBot,
    onUploadExport,
  }: Props = $props();

  const recovery = $derived(importFailureRecovery({ code: view.code, provider: view.provider }));
  const primary = $derived.by(() => {
    if (recovery === "reconnectSlack") {
      return { label: CONNECT_SLACK_AGAIN_CTA, busy: startingOver, run: onStartOver };
    }
    if (recovery === "addBot" && onAddBot) {
      return { label: ADD_BOT_AGAIN_CTA, busy: addingBot, run: onAddBot };
    }
    if (recovery === "uploadExport" && onUploadExport) {
      return { label: UPLOAD_NEW_EXPORT_CTA, busy: false, run: onUploadExport };
    }

    return { label: RETRY_IMPORT_CTA, busy: retrying, run: onRetry };
  });
</script>

<div class="flex flex-col gap-4">
  <div class="flex flex-col gap-1 text-[13px] leading-5" role="alert">
    <p class="text-pretty">
      <ExportFlagText
        text={importFailureLine({ stage: view.stage, code: view.code, provider: view.provider })}
      />
    </p>
    <p class="text-pretty text-muted-foreground tabular-nums">
      {importFailureDetail({ stage: view.stage, messages: view.messages })}
    </p>
  </div>

  {#if needsReconnect}
    <div class="flex flex-col items-start gap-3">
      <p class="text-pretty text-[13px] leading-5" role="status">
        {RETRY_RECONNECT_LINES[view.provider]}
      </p>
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
        disabled={primary.busy}
        aria-busy={primary.busy}
        onclick={primary.run}
      >
        {primary.label}
      </Button>
    </div>
  {/if}
</div>
