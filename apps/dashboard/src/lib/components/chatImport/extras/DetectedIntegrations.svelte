<script lang="ts">
  import type { ChatImportProvider } from "$lib/components/chatImport/types";
  import type { DetectedIntegration } from "./detectedIntegrations";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { resolve } from "$app/paths";
  import { INTEGRATION_SETUP_CTA, INTEGRATIONS_HEADINGS, INTEGRATIONS_NOTE } from "./extrasCopy";

  interface Props {
    provider: ChatImportProvider;
    integrations: ReadonlyArray<DetectedIntegration>;
    class?: string;
  }

  const { provider, integrations, class: className }: Props = $props();
</script>

{#if integrations.length > 0}
  <section
    class={cn("flex flex-col gap-2", className)}
    aria-labelledby="slack-integrations-heading"
  >
    <div class="flex flex-col gap-0.5 px-1">
      <h3 id="slack-integrations-heading" class="text-[13px] font-medium text-foreground">
        {INTEGRATIONS_HEADINGS[provider]}
      </h3>
      <p class="text-pretty text-xs text-muted-foreground">{INTEGRATIONS_NOTE}</p>
    </div>
    <ul class="divide-y divide-border/70 rounded-xl border border-border/70">
      {#each integrations as integration (integration.slug)}
        <li class="flex min-h-11 items-center justify-between gap-4 px-4 py-2 sm:px-5">
          <span class="min-w-0 truncate text-[13px] font-medium">{integration.name}</span>
          <a
            href={resolve("/settings/agents/connectors/add")}
            target="_blank"
            rel="noopener"
            class="shrink-0 rounded-sm text-[13px] text-muted-foreground underline decoration-muted-foreground/50 underline-offset-4 transition-colors hover:text-foreground hover:decoration-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label={m.chat_import_integration_setup_label({ name: integration.name })}
          >
            {INTEGRATION_SETUP_CTA}
          </a>
        </li>
      {/each}
    </ul>
  </section>
{/if}
