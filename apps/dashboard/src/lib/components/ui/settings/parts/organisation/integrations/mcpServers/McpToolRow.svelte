<script lang="ts">
  import type { McpToolAsk, McpToolKind, McpToolReconsentReason, McpToolView } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { cn, Select, Switch } from "@reintersect/ui";
  import { useAgentNoun } from "$lib/preferences";

  const KIND_LABELS = {
    read: m.mcp_connectors_tool_kind_read,
    write: m.mcp_connectors_tool_kind_write,
    destructive: m.mcp_connectors_tool_kind_destructive,
  } satisfies Record<McpToolKind, () => string>;

  const REASON_LABELS = {
    new: m.common_labels_new_badge,
    write: m.mcp_connectors_tool_reason_write,
    destructive: m.mcp_connectors_tool_reason_destructive,
  } satisfies Record<McpToolReconsentReason, () => string>;

  const ASK_LABELS = {
    ask: m.mcp_connectors_tool_approval_ask,
    auto: m.mcp_connectors_tool_approval_auto,
  } satisfies Record<McpToolAsk, () => string>;

  const ASK_OPTIONS: ReadonlyArray<McpToolAsk> = ["ask", "auto"];

  const CHIP_CLASS =
    "inline-flex h-5 items-center rounded-full border px-2 text-[11px] font-medium leading-none";

  interface Props {
    tool: McpToolView;
    onallowed: (allowed: boolean) => void;
    onask: (ask: McpToolAsk) => void;
  }

  const { tool, onallowed, onask }: Props = $props();

  const agentNoun = useAgentNoun();

  const label = $derived(tool.title ?? tool.name);

  const chooseAsk = (next: string) => {
    const ask = ASK_OPTIONS.find((option) => option === next);

    if (ask === undefined || ask === tool.ask) return;

    onask(ask);
  };
</script>

<li class="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
  <div class="min-w-0 flex-1 basis-56">
    <p class="flex flex-wrap items-baseline gap-x-2">
      <span class="text-[13px] font-medium leading-snug">{label}</span>
      {#if tool.title !== null}
        <span class="font-mono text-[11px] text-muted-foreground">{tool.name}</span>
      {/if}
    </p>
    {#if tool.description !== null}
      <p class="mt-0.5 line-clamp-2 text-pretty text-[13px] leading-snug text-muted-foreground">
        {tool.description}
      </p>
    {/if}
    <div class="mt-1.5 flex flex-wrap items-center gap-1.5">
      <span
        class={cn(
          CHIP_CLASS,
          tool.kind === "destructive"
            ? "border-destructive/30 text-destructive"
            : "text-muted-foreground",
        )}
      >
        {KIND_LABELS[tool.kind]()}
      </span>
      {#each tool.reconsent as reason (reason)}
        <span class="{CHIP_CLASS} border-warning/40 bg-warning/10 text-warning">
          {REASON_LABELS[reason]()}
        </span>
      {/each}
    </div>
  </div>

  <div class="ml-auto flex shrink-0 items-center gap-3">
    {#if tool.allowed && tool.choice === "open"}
      <Select.Root type="single" value={tool.ask} onValueChange={chooseAsk}>
        <Select.Trigger
          aria-label={m.mcp_connectors_tool_approval_label({ tool: label })}
          class="h-7 w-auto gap-1 rounded-full border-border/70 bg-transparent px-2.5 py-0 text-xs font-normal text-muted-foreground shadow-none transition-colors hover:bg-muted/50 [&>svg]:size-3"
        >
          {ASK_LABELS[tool.ask]()}
        </Select.Trigger>
        <Select.Content align="end" class="min-w-44">
          {#each ASK_OPTIONS as option (option)}
            <Select.Item value={option}>{ASK_LABELS[option]()}</Select.Item>
          {/each}
        </Select.Content>
      </Select.Root>
    {:else if tool.allowed}
      <span class="text-xs text-muted-foreground">{m.mcp_connectors_tool_approval_always()}</span>
    {/if}
    <Switch
      checked={tool.allowed}
      aria-label={m.mcp_connectors_tool_enabled_label({
        nounLowerPlural: agentNoun.lowerPlural,
        tool: label,
      })}
      onCheckedChange={onallowed}
    />
  </div>
</li>
