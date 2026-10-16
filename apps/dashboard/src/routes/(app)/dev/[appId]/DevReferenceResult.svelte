<script lang="ts">
  import type { IntegrationReferenceUrlResult } from "@reintersect/backend/client";
  import { m } from "@reintersect/copy/messages";
  import { BlockUiTree } from "@reintersect/tiptap-svelte/integrationBlocks";

  interface Props {
    result: IntegrationReferenceUrlResult | null;
  }

  const { result }: Props = $props();

  const granted = $derived(
    result?._tag === "Resolved" && result.details.access === "granted" ? result.details : undefined,
  );
</script>

<div class="flex min-w-0 flex-col gap-2">
  <h3 class="text-xs font-medium text-muted-foreground">
    {m.apps_playground_references_result_heading()}
  </h3>
  {#if granted}
    <dl
      class="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-4 gap-y-1.5 text-[13px] leading-5"
    >
      <dt class="text-muted-foreground">{m.apps_playground_references_title_label()}</dt>
      <dd class="min-w-0 [overflow-wrap:anywhere]">
        <a
          href={granted.url}
          target="_blank"
          rel="noopener noreferrer"
          class="underline decoration-muted-foreground/40 underline-offset-2 hover:decoration-foreground"
          ><!-- biome-ignore format: a line break here renders a visible space before the sr-only hint -->{granted.title}<span
            class="sr-only"
          >
            {m.common_a11y_opens_in_new_tab()}</span
          ></a
        >
      </dd>
      {#if granted.subtitle}
        <dt class="text-muted-foreground">{m.apps_playground_references_subtitle_label()}</dt>
        <dd class="min-w-0 text-pretty">{granted.subtitle}</dd>
      {/if}
      {#if granted.status}
        <dt class="text-muted-foreground">{m.apps_playground_references_status_label()}</dt>
        <dd class="min-w-0">
          {granted.status.label}
          <code class="ms-1 font-mono text-xs text-muted-foreground">{granted.status.state}</code>
        </dd>
      {/if}
      <dt class="text-muted-foreground">{m.apps_playground_summary_label()}</dt>
      <dd class="min-w-0 text-pretty">{granted.summary}</dd>
    </dl>
    {#if granted.block}
      <p class="text-[13px] text-muted-foreground">{m.apps_playground_references_has_block()}</p>
      <BlockUiTree tree={granted.block} standalone>
        {#snippet fallback()}
          <p class="text-[13px] text-muted-foreground">
            {m.apps_playground_references_block_failed()}
          </p>
        {/snippet}
      </BlockUiTree>
    {/if}
  {:else if result?._tag === "Resolved" || result?._tag === "Withheld"}
    <p class="text-pretty text-[13px]">
      {m.apps_playground_references_withheld({ access: result._tag === "Withheld" ? result.access : result.details.access })}
    </p>
  {:else if result?._tag === "Failed"}
    <p class="text-pretty text-[13px] text-muted-foreground">
      {m.apps_playground_references_failed()}
    </p>
  {:else}
    <p class="text-pretty text-[13px] text-muted-foreground">
      {m.apps_playground_references_unmatched()}
    </p>
  {/if}
</div>
