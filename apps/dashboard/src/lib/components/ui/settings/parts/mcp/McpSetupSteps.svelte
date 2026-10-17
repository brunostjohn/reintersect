<script lang="ts">
  import type { McpSetupStep } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import McpSnippet from "./McpSnippet.svelte";

  interface Props {
    steps: ReadonlyArray<McpSetupStep>;
  }

  const { steps }: Props = $props();
</script>

<ol class="flex flex-col">
  {#each steps as step, index (step.title)}
    {@const isLast = index === steps.length - 1}
    <li class="flex gap-4">
      <div class="flex flex-col items-center">
        <span
          class="flex size-7 shrink-0 items-center justify-center rounded-full border border-muted-foreground/25 text-[13px] text-muted-foreground"
        >
          {index + 1}
        </span>
        {#if !isLast}
          <span class="w-px flex-1 bg-border/70" aria-hidden="true"></span>
        {/if}
      </div>
      <div class={cn("min-w-0 flex-1 space-y-1.5", !isLast && "pb-6")}>
        <p class="text-sm font-medium">{step.title}</p>
        {#if step.description}
          <p class="text-[13px] leading-relaxed text-muted-foreground">{step.description}</p>
        {/if}
        {#if step.snippet}
          <McpSnippet
            code={step.snippet.value}
            label={m.settings_user_mcp_copy_snippet({ label: step.snippet.label })}
          />
        {/if}
      </div>
    </li>
  {/each}
</ol>
