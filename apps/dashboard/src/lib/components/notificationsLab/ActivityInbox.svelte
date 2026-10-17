<script lang="ts">
  import type { LabStack, LabStatus } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import ActivityRow from "./ActivityRow.svelte";
  import LabEmpty from "./LabEmpty.svelte";
  import LabError from "./LabError.svelte";
  import StackCard from "./StackCard.svelte";
  import StackSkeleton from "./StackSkeleton.svelte";

  type Tab = "needsYou" | "all" | "snoozed";

  interface Props {
    status: LabStatus;
    needsYou: ReadonlyArray<LabStack>;
    worthKnowing: ReadonlyArray<LabStack>;
    snoozed: ReadonlyArray<LabStack>;
  }

  const { status, needsYou, worthKnowing, snoozed }: Props = $props();

  let tab = $state<Tab>("all");
  let selectedId = $state<string | null>(null);
  let doneIds = $state<ReadonlyArray<string>>([]);
  let listRef = $state<HTMLElement>();

  const source = $derived(
    { needsYou, all: [...needsYou, ...worthKnowing], snoozed }[tab].filter(
      (stack) => !doneIds.includes(stack.id),
    ),
  );
  const selected = $derived(source.find((stack) => stack.id === selectedId) ?? source[0]);
  const tabs = $derived([
    {
      id: "needsYou" as const,
      label: m.notifications_lab_section_needs_you(),
      count: needsYou.length,
    },
    { id: "all" as const, label: m.notifications_lab_tab_all(), count: 0 },
    { id: "snoozed" as const, label: m.notifications_lab_section_snoozed(), count: snoozed.length },
  ]);

  const move = (step: number) => {
    const index = source.findIndex((stack) => stack.id === selected?.id);
    const next = source[Math.min(source.length - 1, Math.max(0, index + step))];

    if (next) selectedId = next.id;
  };

  const markDone = () => {
    if (!selected) return;

    const index = source.findIndex((stack) => stack.id === selected.id);

    selectedId = (source[index + 1] ?? source[index - 1])?.id ?? null;
    doneIds = [...doneIds, selected.id];
  };

  $effect(() => {
    const id = selected?.id;

    if (!(id && listRef?.contains(document.activeElement))) return;

    listRef.querySelector<HTMLElement>(`[data-activity-row="${id}"]`)?.focus();
  });

  const onkeydown = (event: KeyboardEvent) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;

    if (event.key === "j" || event.key === "ArrowDown") move(1);
    else if (event.key === "k" || event.key === "ArrowUp") move(-1);
    else if (event.key === "e") markDone();
    else return;

    event.preventDefault();
  };
</script>

<div class="@container/inbox flex h-full min-h-[36rem] w-full flex-col">
  <header class="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-border/70 px-4 py-2.5">
    <h1 class="text-[15px] font-semibold text-foreground">
      {m.notifications_lab_activity_title()}
    </h1>
    <div class="flex items-center gap-1">
      {#each tabs as item (item.id)}
        <button
          type="button"
          aria-pressed={tab === item.id}
          class={cn(
            "flex h-8 items-center gap-1.5 rounded-md px-2.5 text-[13px] font-medium transition-colors",
            tab === item.id ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground",
          )}
          onclick={() => (tab = item.id)}
        >
          {item.label}
          {#if item.count > 0}
            <span class="tabular-nums text-muted-foreground">{item.count}</span>
          {/if}
        </button>
      {/each}
    </div>
    <p class="ms-auto hidden text-[11px] text-muted-foreground @[48rem]/inbox:block">
      {m.notifications_lab_keys_hint()}
    </p>
  </header>

  {#if status === "loading"}
    <StackSkeleton count={4} compact class="p-4" />
  {:else if status === "error"}
    <LabError />
  {:else if status === "empty" || source.length === 0}
    <LabEmpty />
  {:else}
    <div class="flex min-h-0 flex-1">
      <nav
        class="flex w-full shrink-0 flex-col gap-0.5 overflow-y-auto p-2 @[48rem]/inbox:w-[22rem] @[48rem]/inbox:border-e @[48rem]/inbox:border-border/70"
        aria-label={m.notifications_lab_activity_title()}
        bind:this={listRef}
      >
        {#each source as stack (stack.id)}
          <ActivityRow
            {stack}
            {onkeydown}
            selected={stack.id === selected?.id}
            onselect={() => (selectedId = stack.id)}
          />
          {#if stack.id === selected?.id}
            <div class="px-1 pb-2 pt-1 @[48rem]/inbox:hidden">
              <StackCard {stack} />
            </div>
          {/if}
        {/each}
      </nav>
      <div class="hidden min-w-0 flex-1 overflow-y-auto p-6 @[48rem]/inbox:block">
        {#if selected}
          {#key selected.id}
            <StackCard stack={selected} expanded class="mx-auto max-w-2xl" />
          {/key}
        {/if}
      </div>
    </div>
  {/if}
</div>
