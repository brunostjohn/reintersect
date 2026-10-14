<script lang="ts">
  import type { LabStack, LabStackState } from "./types";
  import Check from "@lucide/svelte/icons/check";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import Info from "@lucide/svelte/icons/info";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn } from "@reintersect/ui";
  import { settle } from "./labMotion";
  import { countLabel, reasonWhy } from "./reasons";
  import StackActions from "./StackActions.svelte";
  import StackEventRow from "./StackEventRow.svelte";
  import StackFooter from "./StackFooter.svelte";
  import StackHeadline from "./StackHeadline.svelte";

  interface Props {
    stack: LabStack;
    compact?: boolean;
    expanded?: boolean;
    class?: string;
  }

  let { stack, compact = false, expanded = $bindable(false), class: className }: Props = $props();

  let localState = $state<LabStackState | null>(null);
  let whyOpen = $state(false);

  const current = $derived(localState ?? stack.state);
  const unread = $derived(current === "new" && stack.newCount > 0);
  const onlyEvent = $derived(stack.events.length === 1 ? stack.events[0] : undefined);
  const lead = $derived(stack.lead ?? (onlyEvent?.kind === "message" ? onlyEvent.text : null));
  const approval = $derived(
    stack.subject.kind === "agentChat" && stack.subject.run === "needsApproval"
      ? stack.events.filter((event) => event.kind === "approval").at(-1)
      : undefined,
  );
  const showLead = $derived(!compact && (lead !== null || approval !== undefined));
  const hiddenCount = $derived(stack.events.length - (showLead ? 1 : 0));
  const sheets = $derived(compact ? 0 : Math.min(2, hiddenCount));
  const regionId = $derived(`${stack.id}-events`);
  const quietLine = $derived(
    current === "muted" ? m.notifications_lab_muted_line() : m.notifications_lab_snoozed_wakes(),
  );

  const setState = (next: LabStackState) => {
    localState = next;
    expanded = false;
  };
  const toggle = () => {
    expanded = !expanded;
  };
</script>

{#snippet quickActions()}
  <StackActions
    ondone={() => setState("done")}
    onsnooze={() => setState("snoozed")}
    onmute={() => setState("muted")}
    onwhy={() => (whyOpen = !whyOpen)}
  />
{/snippet}

<article
  class={cn("@container/stack group/stack relative", className)}
  data-stack-state={current}
  data-stack-size={stack.events.length}
>
  {#if current === "done"}
    <div
      class={cn(
        "flex min-h-11 items-center gap-2.5 px-3.5 py-2 text-[13px] text-muted-foreground",
        !compact && "rounded-xl border border-dashed border-border/70",
      )}
      in:settle
    >
      <Check class="size-3.5 shrink-0" aria-hidden="true" />
      <span class="min-w-0 flex-1 truncate">
        <span class="text-foreground/75">{stack.title}</span>
        <span aria-hidden="true">·</span>
        {m.notifications_lab_done_line()}
      </span>
      <Button
        variant="ghost"
        size="sm"
        class="h-7 rounded-full px-2.5 text-[13px]"
        onclick={() => setState(stack.state)}
      >
        {m.common_actions_undo()}
      </Button>
    </div>
  {:else}
    <div
      class={cn("relative isolate", sheets > 0 && !expanded && (sheets > 1 ? "pb-4" : "pb-2"))}
      in:settle
    >
      {#each Array.from({ length: sheets }, (_, index) => index) as index (index)}
        <div
          class={cn(
            "absolute h-6 rounded-b-xl border border-t-0 border-border transition-[opacity,transform] duration-200 ease-out motion-reduce:transition-opacity",
            index === 0
              ? "inset-x-2.5 bottom-2 bg-muted/70 dark:bg-muted/55"
              : "inset-x-5 bottom-0 bg-muted/40 dark:bg-muted/30",
            sheets === 1 && "bottom-0",
            expanded && "-translate-y-3 opacity-0",
          )}
          style:z-index={-index - 1}
          aria-hidden="true"
        ></div>
      {/each}

      <div
        class={cn(
          "grid grid-cols-[16px_minmax(0,1fr)] gap-x-2.5 transition-colors",
          compact
            ? "px-3.5 py-2.5 hover:bg-muted/30"
            : "rounded-xl border border-border/80 bg-background px-3.5 py-3 hover:bg-muted/15 dark:hover:bg-muted/20",
          current === "snoozed" && "bg-muted/20",
        )}
      >
        <StackHeadline
          {stack}
          {unread}
          snoozed={current === "snoozed"}
          {compact}
          actions={compact ? quickActions : undefined}
        />

        {#if current === "snoozed" || current === "muted"}
          <p class="col-start-2 mt-1 text-xs text-muted-foreground" in:settle>
            {quietLine}
            <button
              type="button"
              class="ms-1 font-medium text-foreground/80 underline-offset-2 hover:underline"
              onclick={() => setState("new")}
            >
              {m.common_actions_undo()}
            </button>
          </p>
        {/if}

        {#if whyOpen}
          <p
            class="col-start-2 mt-1.5 flex items-start gap-1.5 text-xs text-muted-foreground"
            in:settle
          >
            <Info class="mt-0.5 size-3 shrink-0" aria-hidden="true" />
            {reasonWhy(stack.reason)}
          </p>
        {/if}

        {#if showLead}
          <div
            class={cn(
              "col-start-2 grid transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-opacity",
              expanded ? "grid-rows-[0fr] opacity-0" : "grid-rows-[1fr] opacity-100",
            )}
          >
            <blockquote class="min-h-0 overflow-hidden" inert={expanded}>
              {#if approval}
                <div class="mt-2 rounded-lg border border-border/70 bg-muted/30 px-2.5 py-2">
                  <p class="text-xs text-muted-foreground">
                    {m.notifications_lab_event_approval()}
                    <span class="text-foreground/80">{approval.tool}</span>
                  </p>
                  <code class="mt-1 block truncate font-mono text-xs text-foreground"
                    >{approval.detail}</code
                  >
                </div>
              {:else}
                <p
                  class="mt-2 line-clamp-2 border-l-2 border-border ps-2.5 text-[13px] leading-5 text-foreground"
                >
                  {lead}
                </p>
              {/if}
            </blockquote>
          </div>
        {/if}

        {#if compact && hiddenCount > 1}
          <button
            type="button"
            class="col-start-2 mt-0.5 flex h-6 items-center gap-1 justify-self-start rounded-md text-xs text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-expanded={expanded}
            aria-controls={regionId}
            onclick={toggle}
          >
            {expanded
              ? m.notifications_lab_action_collapse()
              : countLabel(stack.subject.kind, hiddenCount)}
            <ChevronDown
              class={cn(
                "size-3 transition-transform duration-200 motion-reduce:transition-none",
                expanded && "rotate-180",
              )}
              aria-hidden="true"
            />
          </button>
        {/if}

        <div
          id={regionId}
          class={cn(
            "col-start-2 grid transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-opacity",
            expanded ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
          )}
        >
          <div class="min-h-0 overflow-hidden" inert={!expanded}>
            <ol class="mt-2 border-t border-border/60 pt-1.5">
              {#each stack.events as event (event.id)}
                <StackEventRow {event} />
              {/each}
            </ol>
          </div>
        </div>

        {#if !compact}
          <StackFooter
            {stack}
            {hiddenCount}
            {expanded}
            {regionId}
            ontoggle={toggle}
            ondone={() => setState("done")}
            onsnooze={() => setState("snoozed")}
            onmute={() => setState("muted")}
            onwhy={() => (whyOpen = !whyOpen)}
          />
        {/if}
      </div>
    </div>
  {/if}
</article>
