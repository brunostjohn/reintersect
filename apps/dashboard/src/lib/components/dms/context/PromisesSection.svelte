<script lang="ts">
  import type { PromiseMachineChange } from "$lib/components/dms/promises/promiseMachine";
  import type { PersonCardAudience, PersonPromiseView } from "$lib/components/persons/types";
  import type { ContextPromise } from "./types";
  import CalendarClock from "@lucide/svelte/icons/calendar-clock";
  import Check from "@lucide/svelte/icons/check";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import X from "@lucide/svelte/icons/x";
  import { m } from "@reintersect/copy/messages";
  import { cn, DropdownContextMenu } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { Array } from "effect";
  import { goto } from "$app/navigation";
  import MachineText from "$lib/components/circleChat/primitives/MachineText.svelte";
  import { PHASE_TONES } from "$lib/components/circleChat/primitives/phases";
  import { MACHINE_TITLE_TONE } from "$lib/components/circleChat/primitives/viewControls";
  import PromiseWhy from "$lib/components/dms/promises/PromiseWhy.svelte";
  import { PROMISE_GLYPHS } from "$lib/components/dms/promises/promiseChipParts";
  import { closedChangeOf } from "$lib/components/dms/promises/promiseMachine";
  import {
    isPromisePastDue,
    promiseDueLabel,
    promiseMachineLabel,
  } from "$lib/components/dms/promises/promises";
  import { ActorAvatar } from "$lib/components/identity";
  import ExternalPromiseItem from "$lib/components/persons/ExternalPromiseItem.svelte";
  import { useZeroMutation } from "$lib/components/zero";
  import ContextSection from "./ContextSection.svelte";

  const PROMISES_LIMIT = 6;

  const ROW_CLASS =
    "-mx-2 flex min-h-9 items-center gap-1 rounded-md px-2 py-1.5 transition-colors hover:bg-muted/50";

  const BODY_CLASS = "flex min-w-0 flex-1 items-start gap-1.5";

  const TEXT_CLASS = "flex min-w-0 flex-1 flex-col gap-0.5";

  const LINE_CLASS = "flex min-w-0 items-center gap-1 text-xs leading-4";

  const LINK_CLASS =
    "rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

  type PromiseItem =
    | { readonly kind: "member"; readonly promise: ContextPromise }
    | { readonly kind: "external"; readonly promise: PersonPromiseView };

  interface Props {
    promises: ReadonlyArray<ContextPromise>;
    externalPromises?: ReadonlyArray<PersonPromiseView>;
    audience?: PersonCardAudience;
    partnerName: string;
    nowMs: number;
  }

  const { promises, externalPromises = [], audience = null, partnerName, nowMs }: Props = $props();

  const markDone = useZeroMutation(() => ({
    mutator: mutators.promise.markDone,
    errorMessage: m.dm_context_promise_done_failed(),
  }));
  const drop = useZeroMutation(() => ({
    mutator: mutators.promise.drop,
    errorMessage: m.dm_context_promise_drop_failed(),
  }));
  const reopen = useZeroMutation(() => ({
    mutator: mutators.promise.reopen,
    errorMessage: m.dm_extras_promise_reopen_failed(),
  }));

  const openCount = $derived(
    Array.filter(promises, ({ state }) => state === "open").length + externalPromises.length,
  );
  const items = $derived([
    ...Array.map(promises, (promise): PromiseItem => ({ kind: "member", promise })),
    ...Array.map(externalPromises, (promise): PromiseItem => ({ kind: "external", promise })),
  ]);

  const ownerLabel = ({ mine, owner }: ContextPromise) =>
    mine
      ? m.dm_context_promise_yours()
      : m.dm_context_promise_theirs({ name: partnerName || owner.shortName });

  const probableOwnerLabel = ({ mine, owner }: ContextPromise) =>
    mine
      ? m.dm_context_promise_probably_yours()
      : m.dm_context_promise_probably_theirs({ name: partnerName || owner.shortName });

  const jumpTo = (href: string | null) => (href === null ? undefined : () => void goto(href));
</script>

{#snippet ownerAvatar(promise: ContextPromise)}
  <span class="flex h-5 shrink-0 items-center" data-dm-context-row-lead="">
    <ActorAvatar identity={promise.owner.identity} sizes="16px" class="size-4" />
  </span>
{/snippet}

{#snippet promiseText(promise: ContextPromise)}
  <MachineText
    wrap
    announce={false}
    class={cn("line-clamp-3 text-[13px] leading-5 [overflow-wrap:anywhere]", MACHINE_TITLE_TONE)}
  >
    <span class="sr-only">{ownerLabel(promise)}:</span>
    {promise.text}
  </MachineText>
{/snippet}

{#snippet probableOwner(promise: ContextPromise, separated: boolean)}
  {#if promise.probable}
    <span
      class="min-w-0 shrink truncate text-xs leading-4 text-muted-foreground"
      data-dm-context-promise-probable=""
    >
      {probableOwnerLabel(promise)}
    </span>
    {#if separated}
      <span class="shrink-0 text-muted-foreground" aria-hidden="true">·</span>
    {/if}
  {/if}
{/snippet}

{#snippet dueLine(promise: ContextPromise)}
  {@const dueLabel = promiseDueLabel(promise.dueAt, nowMs)}
  {@const pastDue = isPromisePastDue(promise.dueAt, nowMs)}
  {#if dueLabel}
    <span
      class={cn(LINE_CLASS, pastDue ? "text-foreground/80" : "text-muted-foreground")}
      data-dm-context-promise-due={pastDue ? "past" : "ahead"}
    >
      {@render probableOwner(promise, true)}
      <CalendarClock
        class={cn("size-3 shrink-0", pastDue && PHASE_TONES.waiting)}
        aria-hidden="true"
      />
      {dueLabel}
    </span>
  {:else if promise.probable}
    <span class={LINE_CLASS}>{@render probableOwner(promise, false)}</span>
  {/if}
{/snippet}

{#snippet plainBody(promise: ContextPromise)}
  {#if promise.href}
    <a href={promise.href} class={cn(BODY_CLASS, LINK_CLASS)}>
      {@render ownerAvatar(promise)}
      <span class={TEXT_CLASS}>
        {@render promiseText(promise)}
        {@render dueLine(promise)}
      </span>
    </a>
  {:else}
    <div class={BODY_CLASS}>
      {@render ownerAvatar(promise)}
      <div class={TEXT_CLASS}>
        {@render promiseText(promise)}
        {@render dueLine(promise)}
      </div>
    </div>
  {/if}
{/snippet}

{#snippet machineBody(promise: ContextPromise, change: PromiseMachineChange)}
  {@const moved = change.kind === "moved"}
  {@const pastDue = moved && isPromisePastDue(promise.dueAt, nowMs)}
  {@const Glyph = moved ? CalendarClock : PROMISE_GLYPHS[promise.state]}
  {@const dueLabel = moved ? promiseDueLabel(promise.dueAt, nowMs) : null}
  <div class={BODY_CLASS}>
    {@render ownerAvatar(promise)}
    <div class={TEXT_CLASS}>
      {#if promise.href}
        <a href={promise.href} class={cn("min-w-0", LINK_CLASS)}>{@render promiseText(promise)}</a>
      {:else}
        {@render promiseText(promise)}
      {/if}

      <span class="flex min-w-0 items-center gap-1" data-dm-context-promise-line={change.kind}>
        {@render probableOwner(promise, true)}
        <PromiseWhy
          text={promise.text}
          state={promise.state}
          dueAt={promise.dueAt}
          {change}
          now={nowMs}
          onjump={jumpTo(promise.citedHref)}
          class={cn(
            "rounded-sm text-xs leading-4",
            pastDue ? "text-foreground/80" : "text-muted-foreground",
          )}
        >
          <Glyph class={cn("size-3 shrink-0", pastDue && PHASE_TONES.waiting)} aria-hidden="true" />
          <span class="min-w-0 truncate">
            {dueLabel ?? promiseMachineLabel({ change, dueAt: promise.dueAt, now: nowMs })}
          </span>
        </PromiseWhy>
      </span>
    </div>
  </div>
{/snippet}

{#snippet openBody(promise: ContextPromise)}
  {#if promise.machine}
    {@render machineBody(promise, promise.machine)}
  {:else}
    {@render plainBody(promise)}
  {/if}
{/snippet}

<ContextSection
  name="promises"
  label={m.dm_context_section_promises()}
  {items}
  key={({ promise }) => promise.id}
  limit={PROMISES_LIMIT}
  count={openCount}
>
  {#snippet row(item)}
    {#if item.kind === "external"}
      <ExternalPromiseItem promise={item.promise} now={nowMs} {audience} class="py-1.5" />
    {:else}
      {@render memberRow(item.promise)}
    {/if}
  {/snippet}
</ContextSection>

{#snippet memberRow(promise: ContextPromise)}
  {@const closed = closedChangeOf(promise.machine)}
  {#if closed}
    <div
      class={ROW_CLASS}
      data-dm-context-promise={promise.mine ? "mine" : "theirs"}
      data-promise-state={promise.state}
    >
      {@render machineBody(promise, closed)}
      {#if promise.canReopen}
        <button
          type="button"
          class="flex h-7 shrink-0 items-center rounded-full px-2 text-xs font-medium text-foreground/80 transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [@media(pointer:coarse)]:h-9"
          aria-label={m.dm_extras_promise_reopen_label()}
          data-promise-undo=""
          onclick={() => void reopen.mutate({ id: promise.id })}
        >
          {m.common_actions_undo()}
        </button>
      {/if}
    </div>
  {:else if promise.mine}
    <DropdownContextMenu.Root>
      <DropdownContextMenu.Area>
        <div class={ROW_CLASS} data-dm-context-promise="mine">
          {@render openBody(promise)}
          <DropdownContextMenu.Button>
            {#snippet child({ props })}
              <button
                {...props}
                type="button"
                class="flex size-7 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [@media(pointer:coarse)]:size-9"
                aria-label={m.dm_context_promise_options()}
              >
                <Ellipsis class="size-4" />
              </button>
            {/snippet}
          </DropdownContextMenu.Button>
        </div>
      </DropdownContextMenu.Area>
      <DropdownContextMenu.Content mobileAccessibleLabel={m.dm_context_promise_options()}>
        <DropdownContextMenu.Item
          onSelect={() => void markDone.mutate({ id: promise.id, via: "button" })}
        >
          <Check class="mr-2 size-4" />
          {m.dm_context_promise_done()}
        </DropdownContextMenu.Item>
        <DropdownContextMenu.Item onSelect={() => void drop.mutate({ id: promise.id })}>
          <X class="mr-2 size-4" />
          {m.dm_context_promise_drop()}
        </DropdownContextMenu.Item>
      </DropdownContextMenu.Content>
    </DropdownContextMenu.Root>
  {:else}
    <div class={ROW_CLASS} data-dm-context-promise="theirs">{@render openBody(promise)}</div>
  {/if}
{/snippet}
