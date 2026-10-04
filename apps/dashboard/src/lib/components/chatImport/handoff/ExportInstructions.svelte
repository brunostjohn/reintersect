<script module lang="ts">
  const FALLBACK_EXPORT_URL = "https://my.slack.com/services/export";

  const exportUrl = (domain: string | null) =>
    domain ? `https://${domain}.slack.com/services/export` : FALLBACK_EXPORT_URL;
</script>

<script lang="ts">
  import ExternalLink from "@lucide/svelte/icons/external-link";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";

  interface Props {
    sourceWorkspaceDomain: string | null;
    windowDays: number;
  }

  const { sourceWorkspaceDomain, windowDays }: Props = $props();
</script>

{#snippet marker(position: number)}
  <span
    class="flex size-5 shrink-0 items-center justify-center rounded-full bg-muted text-[11px] font-medium tabular-nums text-muted-foreground"
    aria-hidden="true"
  >
    {position}
  </span>
{/snippet}

{#snippet connector()}
  <span
    class="absolute top-6 bottom-1 left-2.5 -translate-x-1/2 border-l border-dashed border-border"
    aria-hidden="true"
  ></span>
{/snippet}

<ol class="flex flex-col text-[13px] leading-5">
  <li class="relative flex gap-3 pb-4">
    {@render marker(1)}
    {@render connector()}
    <div class="flex min-w-0 flex-col items-start gap-2">
      <span>{m.chat_import_instructions_open_step()}</span>
      <Button
        variant="outline"
        size="sm"
        class="h-8 rounded-md text-[13px]"
        href={exportUrl(sourceWorkspaceDomain)}
        target="_blank"
        rel="noopener noreferrer"
      >
        {m.chat_import_instructions_open_cta()}
        <ExternalLink class="size-3.5" aria-hidden="true" />
      </Button>
    </div>
  </li>
  <li class="relative flex gap-3 pb-4">
    {@render marker(2)}
    {@render connector()}
    <span>{m.chat_import_instructions_range_step({ days: windowDays })}</span>
  </li>
  <li class="flex gap-3">
    {@render marker(3)}
    <span>{m.chat_import_instructions_email_step()}</span>
  </li>
</ol>
