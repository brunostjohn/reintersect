<script lang="ts">
  import type { McpToolDraft } from "./mcpToolDraft.svelte";
  import type { McpToolsNotice } from "./types";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import RefreshCw from "@lucide/svelte/icons/refresh-cw";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn } from "@reintersect/ui";
  import { formatConnectionDate } from "$lib/components/connections/formatConnectionDate";
  import { IntegrationSection } from "$lib/components/ui/settings/parts/integrations";
  import { useAgentNoun } from "$lib/preferences";
  import McpToolRow from "./McpToolRow.svelte";
  import { allowedCount } from "./mcpTools";

  const NOTICE_LINES = {
    changed: m.mcp_connectors_tools_changed_notice,
    destructive: m.mcp_connectors_tools_destructive_notice,
  } satisfies Record<McpToolsNotice, () => string>;

  const SAVE_CLASS =
    "h-8 rounded-full bg-brand-600 px-3 text-[13px] text-white hover:bg-brand-700 disabled:bg-brand-600/60 disabled:text-white/80";
  const QUIET_BUTTON_CLASS = "h-8 gap-1.5 rounded-full px-3 text-[13px] text-muted-foreground";
  const MESSAGE_CLASS = "px-4 py-3 text-[13px] leading-snug text-muted-foreground";

  interface Props {
    draft: McpToolDraft;
    checkedAt: number | null;
    connected: boolean;
    checking: boolean;
    checkNote?: string | null;
    saving: boolean;
    oncheck: () => void;
    onsave: () => void;
  }

  const {
    draft,
    checkedAt,
    connected,
    checking,
    checkNote = null,
    saving,
    oncheck,
    onsave,
  }: Props = $props();

  const agentNoun = useAgentNoun();

  const total = $derived(draft.rows.length);
  const on = $derived(allowedCount(draft.rows));
  const checkedLine = $derived.by(() => {
    if (checkedAt === null) return null;

    const date = formatConnectionDate(new Date(checkedAt).toISOString());

    return date === null ? null : m.mcp_connectors_tools_checked_on({ date });
  });
</script>

{#snippet countAside()}
  {#if total > 0}
    <p class="text-xs tabular-nums text-muted-foreground">
      {m.mcp_connectors_tools_count({ on, total })}
    </p>
    <Button
      variant="ghost"
      size="sm"
      class="h-7 rounded-full px-2.5 text-xs text-muted-foreground"
      onclick={() => draft.setAll(on < total)}
    >
      {on < total ? m.mcp_connectors_tools_turn_all_on() : m.mcp_connectors_tools_turn_all_off()}
    </Button>
  {/if}
{/snippet}

{#snippet checkButton(label: string)}
  <Button
    variant="ghost"
    size="sm"
    class={QUIET_BUTTON_CLASS}
    disabled={checking}
    onclick={oncheck}
  >
    <RefreshCw class={cn("size-3.5", checking && "animate-spin")} aria-hidden="true" />
    {label}
  </Button>
{/snippet}

<IntegrationSection
  title={m.mcp_connectors_tools_title()}
  description={m.mcp_connectors_tools_description({ nounLowerPlural: agentNoun.lowerPlural })}
  aside={countAside}
>
  {#if draft.notice !== null}
    <p
      class="border-b border-warning/30 bg-warning/5 px-4 py-2.5 text-pretty text-[13px] leading-snug text-warning"
      role="status"
    >
      {NOTICE_LINES[draft.notice]()}
    </p>
  {/if}

  {#if checkedAt === null}
    <div class={MESSAGE_CLASS}>
      {#if checkNote !== null}
        <p role="status">{checkNote}</p>
      {:else}
        <p>
          {connected
            ? m.mcp_connectors_tools_waiting_connected()
            : m.mcp_connectors_tools_waiting()}
        </p>
      {/if}
      {#if connected}
        <div class="-ml-3 mt-1.5">{@render checkButton(m.mcp_connectors_tools_check())}</div>
      {/if}
    </div>
  {:else}
    {#if total === 0}
      <p class={MESSAGE_CLASS}>{m.mcp_connectors_tools_none()}</p>
    {:else}
      <ul class="divide-y divide-muted-foreground/20">
        {#each draft.rows as tool (tool.name)}
          <McpToolRow
            {tool}
            onallowed={(allowed) => draft.setAllowed(tool.name, allowed)}
            onask={(ask) => draft.setAsk(tool.name, ask)}
          />
        {/each}
      </ul>
    {/if}
    <div
      class="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-muted-foreground/20 px-4 py-2"
    >
      {#if checkNote !== null}
        <p class="min-w-0 flex-1 text-xs text-muted-foreground" role="status">{checkNote}</p>
      {:else if checkedLine !== null}
        <p class="min-w-0 flex-1 text-xs text-muted-foreground">{checkedLine}</p>
      {/if}
      <div class="ml-auto">{@render checkButton(m.mcp_connectors_tools_refresh())}</div>
    </div>
  {/if}
</IntegrationSection>

{#if draft.pending && checkedAt !== null}
  <div
    class="sticky bottom-4 z-10 mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border bg-background px-4 py-2.5 shadow-lg"
  >
    <p class="min-w-0 flex-1 basis-48 text-[13px] leading-snug text-muted-foreground">
      {draft.dirty ? m.mcp_connectors_tools_unsaved() : m.mcp_connectors_tools_review_hint()}
    </p>
    <div class="ml-auto flex shrink-0 items-center gap-2">
      {#if draft.dirty}
        <Button
          variant="ghost"
          size="sm"
          class="h-8 rounded-full px-3 text-[13px]"
          disabled={saving}
          onclick={() => draft.discard()}
        >
          {m.mcp_connectors_tools_discard()}
        </Button>
      {/if}
      <Button size="sm" class={SAVE_CLASS} disabled={saving} onclick={onsave}>
        {#if saving}
          <LoaderCircle class="size-3.5 animate-spin" aria-hidden="true" />
        {/if}
        {m.common_actions_save()}
      </Button>
    </div>
  </div>
{/if}
