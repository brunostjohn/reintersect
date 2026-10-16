<script lang="ts">
  import type { ToolApprovalRequestedOutput } from "@reintersect/background-jobs/ai/approvals";
  import type { BlockUiAttribution } from "@reintersect/tiptap-svelte/integrationBlocks";
  import type { ToolApprovalStatus, ToolApprovalViewer } from "./types";
  import BanIcon from "@lucide/svelte/icons/ban";
  import CircleCheckIcon from "@lucide/svelte/icons/circle-check";
  import Clock3Icon from "@lucide/svelte/icons/clock-3";
  import TriangleAlertIcon from "@lucide/svelte/icons/triangle-alert";
  import { m } from "@reintersect/copy/messages";
  import { provideContentMutations } from "@reintersect/tiptap-svelte";
  import { IntegrationBlockNode } from "@reintersect/tiptap-svelte/integrationBlocks";
  import { Button } from "@reintersect/ui";
  import BlockPreview from "$lib/components/agents/integrations/BlockPreview.svelte";
  import { AppLogo } from "$lib/components/apps";
  import McpServerTile from "$lib/components/ui/settings/parts/organisation/integrations/mcpServers/McpServerTile.svelte";
  import ApprovalArguments from "./ApprovalArguments.svelte";
  import { approvalRemainingLabel } from "./approvalRequest";

  interface Props {
    request: ToolApprovalRequestedOutput;
    status: ToolApprovalStatus;
    nowMs: number;
    viewer: ToolApprovalViewer;
    app?: { readonly appId: string; readonly iconAssetId: string | null };
    attribution?: BlockUiAttribution;
    onApprove?: () => void;
    onDeny?: () => void;
  }

  const { request, status, nowMs, viewer, app, attribution, onApprove, onDeny }: Props = $props();

  const titleId = $props.id();

  provideContentMutations(() => false);

  const RESOLVED_LINES = {
    approved: () => m.agent_approvals_status_approved(),
    denied: () => m.agent_approvals_status_denied(),
    expired: () => m.agent_approvals_status_expired(),
  } as const;

  const remaining = $derived(approvalRemainingLabel(request.expiresAt - nowMs));
  const resolvedLine = $derived(status === "pending" ? "" : RESOLVED_LINES[status]());
</script>

<section
  aria-labelledby={titleId}
  class="bg-muted/40 flex flex-col gap-3 rounded-xl p-3 text-[13px] leading-[1.4]"
>
  <header class="flex items-center gap-2.5">
    {#if app}
      <AppLogo appId={app.appId} name={request.appName} iconAssetId={app.iconAssetId} />
    {:else}
      <McpServerTile />
    {/if}
    <div class="flex min-w-0 flex-1 flex-col">
      <p id={titleId} class="text-foreground text-sm leading-5 font-medium text-pretty">
        {request.toolTitle}
      </p>
      <p class="text-muted-foreground truncate text-xs">{request.appName}</p>
    </div>
    {#if request.destructive}
      <span class="flex h-[1lh] shrink-0 items-center self-start text-sm leading-5">
        <span
          class="border-destructive/30 text-destructive inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] leading-[1.4] font-medium"
        >
          <TriangleAlertIcon class="size-3" aria-hidden="true" />
          {m.agent_approvals_destructive()}
        </span>
      </span>
    {/if}
  </header>

  <p class="text-foreground/90 text-pretty break-words">{request.summary}</p>

  {#if request.arguments.length > 0}
    <ApprovalArguments entries={request.arguments} />
  {/if}

  {#if request.previewBlock}
    <figure class="m-0 min-w-0" aria-label={m.agent_approvals_preview_label()}>
      <IntegrationBlockNode attrs={request.previewBlock} />
    </figure>
  {:else if request.preview}
    <BlockPreview
      tree={request.preview}
      fallbackText={request.preview.attrs.summary}
      {attribution}
      label={m.agent_approvals_preview_label()}
    />
  {/if}

  <footer class="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
    {#if status === "pending"}
      <div class="text-muted-foreground flex min-w-0 flex-col gap-0.5">
        <p class="flex items-center gap-1.5 tabular-nums">
          <Clock3Icon class="size-3.5 shrink-0" aria-hidden="true" />
          {remaining}
        </p>
        {#if viewer === "observer"}
          <p class="text-pretty">{m.agent_approvals_approver_only()}</p>
        {/if}
      </div>

      {#if viewer === "approver"}
        <div class="ms-auto flex items-center gap-2">
          <Button variant="outline" size="sm" class="h-8 rounded-full" onclick={onDeny}>
            {m.agent_approvals_deny()}
          </Button>
          <Button
            variant={request.destructive ? "destructive" : "default"}
            size="sm"
            class="h-8 rounded-full"
            onclick={onApprove}
          >
            {m.agent_approvals_approve()}
          </Button>
        </div>
      {/if}
    {:else}
      <p class="text-muted-foreground flex items-center gap-1.5">
        {#if status === "approved"}
          <CircleCheckIcon class="text-success size-3.5 shrink-0" aria-hidden="true" />
        {:else if status === "denied"}
          <BanIcon class="size-3.5 shrink-0" aria-hidden="true" />
        {:else}
          <Clock3Icon class="size-3.5 shrink-0" aria-hidden="true" />
        {/if}
        {resolvedLine}
      </p>
    {/if}
  </footer>
  <span class="sr-only" role="status">{resolvedLine}</span>
</section>
