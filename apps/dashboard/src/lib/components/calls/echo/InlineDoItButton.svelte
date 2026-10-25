<script lang="ts">
  import type { DoItStart } from "$lib/components/calls/types";
  import type { DoItAttempt } from "./doIt";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { cn, Tooltip } from "@reintersect/ui";
  import { useAgentNoun } from "$lib/preferences";

  interface Props {
    blocked: boolean;
    onstart: () => Promise<DoItStart>;
  }

  const { blocked, onstart }: Props = $props();

  const ACTION_CLASS =
    "relative inline-flex h-6 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-border px-2 text-xs font-medium text-foreground transition-colors before:absolute before:-inset-x-1 before:-inset-y-1.5 hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";

  const agentNoun = useAgentNoun();

  let attempt = $state<DoItAttempt>(null);

  const start = async () => {
    if (attempt === "pending" || attempt === "started") return;

    attempt = "pending";
    attempt = await onstart().catch((): DoItStart => "failed");
  };
</script>

{#if attempt === "started"}
  <span class="text-xs text-muted-foreground" role="status">{m.calls_panel_do_it_started()}</span>
{:else if attempt === "taken"}
  <span class="text-xs text-muted-foreground" role="status">
    {m.calls_panel_do_it_taken({ noun: agentNoun.lower })}
  </span>
{:else if blocked || attempt === "noModel"}
  <Tooltip.Root delayDuration={300}>
    <Tooltip.Trigger>
      {#snippet child({ props })}
        <button
          {...props}
          type="button"
          class={cn(ACTION_CLASS, "cursor-default text-muted-foreground hover:bg-transparent")}
          aria-disabled="true"
        >
          {m.calls_panel_do_it()}
        </button>
      {/snippet}
    </Tooltip.Trigger>
    <Tooltip.Content>{m.calls_panel_do_it_no_model({ noun: agentNoun.lower })}</Tooltip.Content>
  </Tooltip.Root>
{:else}
  <button
    type="button"
    class={cn(ACTION_CLASS, attempt === "failed" && "text-muted-foreground hover:text-foreground")}
    disabled={attempt === "pending"}
    aria-busy={attempt === "pending"}
    onclick={() => void start()}
  >
    {#if attempt === "pending"}
      <LoaderCircle class="size-3 animate-spin motion-reduce:animate-none" aria-hidden="true" />
    {/if}
    {attempt === "failed" ? m.calls_panel_do_it_start_failed() : m.calls_panel_do_it()}
  </button>
{/if}
