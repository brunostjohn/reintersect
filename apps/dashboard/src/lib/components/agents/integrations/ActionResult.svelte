<script lang="ts">
  import type { IntegrationActionOutput } from "@reintersect/background-jobs/ai/integrations";
  import ChevronRightIcon from "@lucide/svelte/icons/chevron-right";
  import CircleCheckIcon from "@lucide/svelte/icons/circle-check";
  import ExternalLinkIcon from "@lucide/svelte/icons/external-link";
  import InfoIcon from "@lucide/svelte/icons/info";
  import TriangleAlertIcon from "@lucide/svelte/icons/triangle-alert";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn } from "@reintersect/ui";
  import { Option, Record } from "effect";
  import { actionFailureLine } from "./integrationActivity";
  import { noticeToneOf, offeredArgumentLines, safeExternalUrl } from "./integrationToolParts";

  interface Props {
    output: IntegrationActionOutput;
    appName?: string;
  }

  const { output, appName }: Props = $props();

  const tone = $derived(
    output.status === "completed" && output.notice ? noticeToneOf(output.notice.tone) : "neutral",
  );
  const openUrl = $derived(
    output.status === "completed"
      ? Option.getOrUndefined(Option.flatMap(Option.fromNullable(output.openUrl), safeExternalUrl))
      : undefined,
  );
  const fieldErrors = $derived(
    output.status === "completed" ? Record.toEntries(output.fieldErrors ?? {}) : [],
  );
  const offered = $derived(
    output.status === "failed" ? offeredArgumentLines(output.offered ?? []) : [],
  );
</script>

<div class="flex flex-col gap-2 text-[13px] leading-[1.4]">
  {#if output.status === "completed"}
    {#if !output.notice && fieldErrors.length === 0 && openUrl === undefined}
      <p class="text-muted-foreground text-pretty">
        {m.agent_approvals_action_completed_quietly()}
      </p>
    {/if}

    {#if output.notice}
      <p class="flex items-start gap-2 text-pretty">
        <span class="flex h-[1lh] shrink-0 items-center">
          {#if tone === "success"}
            <CircleCheckIcon class="text-success size-3.5" aria-hidden="true" />
          {:else if tone === "warning" || tone === "danger"}
            <TriangleAlertIcon
              class={cn("size-3.5", tone === "danger" ? "text-destructive" : "text-warning")}
              aria-hidden="true"
            />
          {:else}
            <InfoIcon class="text-muted-foreground size-3.5" aria-hidden="true" />
          {/if}
        </span>
        <span class="text-foreground/90 min-w-0 break-words">{output.notice.text}</span>
      </p>
    {/if}

    {#if fieldErrors.length > 0}
      <dl
        class={cn(
          "grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-3 gap-y-1",
          output.notice && "ps-[1.375rem]",
        )}
      >
        {#each fieldErrors as [field, message] (field)}
          <dt class="text-muted-foreground max-w-40 font-mono text-xs break-all">{field}</dt>
          <dd class="text-foreground/90 min-w-0 break-words">{message}</dd>
        {/each}
      </dl>
    {/if}

    {#if openUrl}
      <Button
        variant="outline"
        size="sm"
        class="h-8 w-fit rounded-full"
        href={openUrl}
        target="_blank"
        rel="noopener noreferrer"
      >
        <ExternalLinkIcon aria-hidden="true" />
        {appName === undefined
          ? m.common_actions_open()
          : m.agent_approvals_action_open({ appName })}
      </Button>
    {/if}
  {:else}
    <p class="text-muted-foreground text-pretty">{actionFailureLine(output.reason)}</p>

    {#if offered.length > 0}
      <details class="group/offered">
        <summary
          class="text-muted-foreground hover:text-foreground focus-visible:ring-ring flex w-fit cursor-pointer list-none items-center gap-1 rounded-sm transition-colors focus-visible:ring-2 focus-visible:outline-none [&::-webkit-details-marker]:hidden"
        >
          <ChevronRightIcon
            class="size-3.5 transition-transform group-open/offered:rotate-90 motion-reduce:transition-none"
            aria-hidden="true"
          />
          {m.agent_approvals_action_offered({ count: offered.length })}
        </summary>
        <ul class="mt-1.5 flex flex-col gap-1 ps-[1.125rem]">
          {#each offered as line, index (index)}
            <li class="text-foreground/80 font-mono text-xs break-words">{line}</li>
          {/each}
        </ul>
      </details>
    {/if}
  {/if}
</div>
