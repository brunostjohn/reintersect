<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { cn } from "#lib/utils.js";
  import type { ToolPart } from "#lib/components/prompt-kit/tool/types.js";
  import type { HTMLAttributes } from "svelte/elements";

  let {
    toolPart,
    class: className,
    ...restProps
  }: {
    toolPart: ToolPart;
    class?: string;
  } & HTMLAttributes<HTMLDivElement> = $props();

  function formatValue(value: unknown): string {
    if (value === null) return "null";
    if (value === undefined) return "undefined";
    if (typeof value === "string") return value;
    if (typeof value === "object") {
      return JSON.stringify(value, null, 2);
    }
    return String(value);
  }

  const { input, output, state, toolCallId, errorText } = $derived(toolPart);
</script>

<div class={cn("bg-background space-y-3 p-3", className)} {...restProps}>
  {#if input && Object.keys(input).length > 0}
    <div>
      <h4 class="text-muted-foreground mb-2 text-sm font-medium">{m.common_labels_input()}</h4>
      <div class="bg-background rounded border p-2 font-mono text-sm">
        {#each Object.entries(input) as [key, value]}
          <div class="mb-1">
            <span class="text-muted-foreground">{key}:</span>
            <span>{formatValue(value)}</span>
          </div>
        {/each}
      </div>
    </div>
  {/if}

  {#if output}
    <div>
      <h4 class="text-muted-foreground mb-2 text-sm font-medium">{m.ui_label_output()}</h4>
      <div class="bg-background max-h-60 overflow-auto rounded border p-2 font-mono text-sm">
        <pre class="whitespace-pre-wrap">{formatValue(output)}</pre>
      </div>
    </div>
  {/if}

  {#if state === "output-error" && errorText}
    <div>
      <h4 class="mb-2 text-sm font-medium text-red-500">{m.common_feedback_error()}</h4>
      <div
        class="bg-background rounded border border-red-200 p-2 text-sm dark:border-red-950 dark:bg-red-900/20"
      >
        {errorText}
      </div>
    </div>
  {/if}

  {#if state === "input-streaming"}
    <div class="text-muted-foreground text-sm">{m.ui_tool_details_processing()}</div>
  {/if}

  {#if toolCallId}
    <div class="text-muted-foreground border-t border-blue-200 pt-2 text-xs">
      <span class="font-mono">{m.ui_tool_details_call_id({ callId: toolCallId })}</span>
    </div>
  {/if}
</div>
