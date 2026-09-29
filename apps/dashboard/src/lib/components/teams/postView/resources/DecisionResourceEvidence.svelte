<script module lang="ts">
  const CONTENT_CLASS =
    "w-[min(calc(100vw-2rem),470px)] overflow-hidden rounded-xl border-card-foreground/15 bg-primary-foreground bg-opacity-100 p-0 text-primary shadow-lg backdrop-blur-lg backdrop-saturate-150 dark:backdrop-brightness-75";
</script>

<script lang="ts">
  import type { DecisionResource, DecisionResourceStatement } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { CitationExcerpt, REFERENCE_TAG_CLASS } from "@reintersect/tiptap-svelte";
  import {
    cn,
    Drawer,
    HoverCard,
    mergeProps,
    Popover,
    ScrollArea,
    useIsPhone,
  } from "@reintersect/ui";
  import { tick, untrack } from "svelte";
  import { analytics } from "$lib/analytics";
  import { RESOURCE_CHIPS } from "./resourceChip";

  interface Props {
    resource: DecisionResource;
    decisionId: string;
    postId: string;
    statements: readonly DecisionResourceStatement[];
    onselect: (statement: DecisionResourceStatement) => boolean;
  }

  const { resource, decisionId, postId, statements, onselect }: Props = $props();

  const isPhone = useIsPhone();
  const triggerId = $props.id();
  const contentId = `${triggerId}-citations`;

  let open = $state(false);
  let hovering = $state(false);
  let selected = $state(false);
  let trigger = $state<HTMLButtonElement | null>(null);
  const cited = $derived(resource.citationCount > 0);
  const chip = $derived(RESOURCE_CHIPS[cited ? "cited" : "linked"]);
  const ChipIcon = $derived(chip.icon);
  const label = $derived(
    cited ? m.circles_resource_chip_cited() : m.circles_decision_resource_referenced(),
  );
  const visible = $derived(cited && (open || hovering));
  const viewedCitations = new Set<string>();

  $effect(() => {
    if (!visible) return;

    untrack(() => {
      const viewKey = `${decisionId}:${resource.externalRef}`;
      if (viewedCitations.has(viewKey)) return;

      viewedCitations.add(viewKey);
      analytics.capture("decision_resource_citations_viewed", {
        decision_id: decisionId,
        post_id: postId,
        provider: resource.provider,
        citation_count: resource.citationCount,
        statement_count: statements.length,
      });
    });
  });

  const onOpenChange = (next: boolean) => {
    hovering = false;
    if (next) selected = false;
  };
  const onCloseAutoFocus = (event: Event) => {
    if (selected) event.preventDefault();
  };

  const select = async (statement: DecisionResourceStatement) => {
    selected = true;
    open = false;
    hovering = false;
    await tick();
    if (!onselect(statement)) return;

    analytics.capture("decision_resource_statement_viewed", {
      decision_id: decisionId,
      post_id: postId,
      provider: resource.provider,
    });
  };
</script>

{#snippet pill()}
  <ChipIcon class="size-3" aria-hidden="true" />
  {label}
{/snippet}

{#snippet triggerButton(props: Record<string, unknown>)}
  <button
    bind:this={trigger}
    {...props}
    type="button"
    class={cn(
      REFERENCE_TAG_CLASS,
      "border border-transparent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
      chip.tone,
    )}
    aria-label={m.circles_decision_resource_show_statements()}
  >
    {@render pill()}
  </button>
{/snippet}

{#if !cited}
  <span class={cn(REFERENCE_TAG_CLASS, "border border-transparent", chip.tone)}>
    {@render pill()}
  </span>
{:else if isPhone.current}
  <Drawer.Root bind:open {onOpenChange}>
    <Drawer.Trigger>
      {#snippet child({ props })}
        {@render triggerButton(props)}
      {/snippet}
    </Drawer.Trigger>
    <Drawer.Content class="max-h-[90dvh] overflow-hidden" {onCloseAutoFocus}>
      <Drawer.Title class="sr-only">{m.circles_decision_resource_statements()}</Drawer.Title>
      <div class="min-h-0 pb-6 pt-2">{@render contents()}</div>
    </Drawer.Content>
  </Drawer.Root>
{:else}
  <Popover.Root bind:open {onOpenChange}>
    <HoverCard.Root bind:open={hovering} openDelay={700} closeDelay={120}>
      <Popover.Trigger id={triggerId}>
        {#snippet child({ props: popoverProps })}
          <HoverCard.Trigger id={triggerId}>
            {#snippet child({ props: hoverProps })}
              {@render triggerButton(mergeProps({ ...hoverProps, onfocus: undefined }, popoverProps, {
                "aria-expanded": visible,
                "aria-controls": visible ? contentId : undefined,
              }))}
            {/snippet}
          </HoverCard.Trigger>
        {/snippet}
      </Popover.Trigger>
      {#if !open}
        <HoverCard.Content
          id={contentId}
          class={CONTENT_CLASS}
          align="end"
          sideOffset={8}
          role="dialog"
          aria-label={m.circles_decision_resource_statements()}
        >
          {@render contents()}
        </HoverCard.Content>
      {/if}
    </HoverCard.Root>
    <Popover.Content
      customAnchor={trigger}
      id={contentId}
      role="dialog"
      class={CONTENT_CLASS}
      align="end"
      sideOffset={8}
      aria-label={m.circles_decision_resource_statements()}
      {onCloseAutoFocus}
    >
      {@render contents()}
    </Popover.Content>
  </Popover.Root>
{/if}

{#snippet contents()}
  <ScrollArea.Root
    type="auto"
    class="[&_[data-scroll-area-viewport]]:max-h-[min(320px,60dvh)] [&:has([data-scroll-area-scrollbar])_[data-scroll-area-viewport]]:pr-2.5"
  >
    <div class="flex items-center gap-2 px-4 pt-3 text-xs">
      {#if statements.length > 0}
        <span class="shrink-0 font-medium text-muted-foreground">
          {m.circles_decision_resource_statements_count({ count: statements.length })}
        </span>
      {/if}
      <span class="ml-auto min-w-0 truncate text-muted-foreground/80">
        {m.circles_decision_resource_statements()}
      </span>
    </div>
    {#if statements.length === 0}
      <p class="px-4 pb-4 pt-3 text-[13px] leading-[1.5] text-muted-foreground">
        {m.circles_decision_resource_no_statements()}
      </p>
    {:else}
      <ul class="flex flex-col gap-0.5 divide-y divide-card-foreground/10 px-1.5 pb-2.5 pt-2">
        {#each statements as statement (`${statement.sourcesKey}:${statement.offset}`)}
          <li>
            <button
              type="button"
              class="w-full rounded-[9px] px-2.5 py-2 text-left text-[13px] font-normal leading-[1.5] text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring"
              onclick={() => select(statement)}
            >
              <CitationExcerpt content={statement.content} quote={statement.text} />
            </button>
          </li>
        {/each}
      </ul>
    {/if}
  </ScrollArea.Root>
{/snippet}
