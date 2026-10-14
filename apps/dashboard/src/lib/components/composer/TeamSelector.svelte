<script module lang="ts">
  const PICKER_CIRCLE_LIMIT = 50;
</script>

<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { queries } from "@reintersect/zero";
  import Check from "@lucide/svelte/icons/check";
  import X from "@lucide/svelte/icons/x";
  import { m } from "@reintersect/copy/messages";
  import { Button, Command, cn, Dialog, Popover } from "@reintersect/ui";
  import { Array, Option } from "effect";
  import { tick } from "svelte";

  type ComposerCircleItem = QueryResultType<typeof queries.circles.myCircles>[number];
  type ComposerCircleTeam = NonNullable<ComposerCircleItem["team"]>;

  interface Props {
    circles: ComposerCircleItem[];
    selectedCircleId: string | null;
    chatCirclesHidden: boolean;
    compact?: boolean;
    onSelect: (circleId: string) => void;
  }

  const {
    circles,
    selectedCircleId,
    chatCirclesHidden,
    compact = false,
    onSelect,
  }: Props = $props();

  let open = $state(false);
  let query = $state("");
  let triggerRef: HTMLButtonElement | null = $state(null);
  let searchRef: HTMLInputElement | null = $state(null);

  const itemValue = ({ name, slug }: ComposerCircleTeam) => `${name} ${slug}`;

  const selectedCircle = $derived(circles.find(({ team }) => team?.id === selectedCircleId)?.team);
  const teams = $derived(Array.filterMap(circles, ({ team }) => Option.fromNullable(team)));
  const needle = $derived(query.trim().toLocaleLowerCase());
  const firstMatches = $derived(
    Array.take(
      needle
        ? Array.filter(teams, (team) => itemValue(team).toLocaleLowerCase().includes(needle))
        : teams,
      PICKER_CIRCLE_LIMIT,
    ),
  );
  const shownTeams = $derived(
    selectedCircle && !needle && !Array.some(firstMatches, ({ id }) => id === selectedCircle.id)
      ? Array.append(firstMatches, selectedCircle)
      : firstMatches,
  );
  const placeholder = $derived(
    chatCirclesHidden && circles.length === 0
      ? m.composer_circle_select_no_conversation_circles()
      : m.composer_circle_select_placeholder(),
  );
  const emptyMessage = $derived(
    chatCirclesHidden
      ? m.composer_circle_picker_chat_circles_left_out()
      : m.composer_circle_picker_empty(),
  );

  const handleOpenChange = (nextOpen: boolean) => {
    open = nextOpen;
    if (!nextOpen) return;

    query = "";
    if (compact) return;

    void tick().then(() => searchRef?.focus());
  };

  const selectCircle = (circleId: string) => {
    onSelect(circleId);
    open = false;
  };

  export const focus = () => {
    triggerRef?.focus();
  };
</script>

{#if compact}
  <Dialog.Root {open} onOpenChange={handleOpenChange}>
    <Dialog.Trigger>
      {#snippet child({ props: triggerProps })}
        {@render trigger(triggerProps)}
      {/snippet}
    </Dialog.Trigger>

    <Dialog.Content
      hideClose
      class="w-[min(calc(100vw-3rem),16rem)] overflow-hidden rounded-2xl border border-card-foreground/15 bg-primary-foreground bg-opacity-100 p-0 text-primary shadow-lg backdrop-blur-lg backdrop-saturate-150 data-[state=closed]:!zoom-out-100 data-[state=open]:!zoom-in-100 dark:backdrop-brightness-75"
      style="top: calc(50% + 3rem);"
      onOpenAutoFocus={(e) => e.preventDefault()}
    >
      {@render mobileContent()}
    </Dialog.Content>
  </Dialog.Root>
{:else}
  <Popover.Root {open} onOpenChange={handleOpenChange}>
    <Popover.Trigger>
      {#snippet child({ props: triggerProps })}
        {@render trigger(triggerProps)}
      {/snippet}
    </Popover.Trigger>

    <Popover.Content
      align="start"
      class="w-[min(calc(100vw-2rem),13rem)] rounded-xl border border-card-foreground/15 bg-primary-foreground bg-opacity-100 p-1 text-primary shadow-lg backdrop-blur-lg backdrop-saturate-150 dark:backdrop-brightness-75"
      onOpenAutoFocus={(e) => e.preventDefault()}
    >
      {@render picker(false)}
    </Popover.Content>
  </Popover.Root>
{/if}

{#snippet trigger(props: Record<string, unknown>)}
  <Button
    {...props}
    type="button"
    variant="outline"
    class={compact
      ? "h-auto w-fit max-w-[calc(100vw-2rem)] justify-start rounded-xl border-transparent bg-muted/50 px-3 py-2 text-primary hover:bg-muted focus-visible:ring-offset-0 data-[state=open]:bg-muted"
      : "h-auto w-fit max-w-[calc(100vw-2rem)] justify-start rounded-xl border-transparent bg-muted/50 px-4 py-1.5 text-primary hover:bg-muted focus-visible:ring-offset-0 data-[state=open]:bg-muted"}
    bind:ref={triggerRef}
    aria-label={m.composer_circle_select_label()}
  >
    {#if selectedCircle}
      <span>{selectedCircle.emoji ?? "#"}</span>
      <span class="min-w-0 truncate font-normal">{selectedCircle.name}</span>
    {:else}
      <span class="min-w-0 truncate text-muted-foreground">{placeholder}</span>
    {/if}
  </Button>
{/snippet}

{#snippet mobileContent()}
  <div class="relative px-4 pb-1 pt-4">
    <Dialog.Title class="text-base font-semibold text-primary"
      >{m.common_labels_circle()}</Dialog.Title
    >
    <Dialog.Close
      class="absolute right-2 top-2 inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-muted/70 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      aria-label={m.composer_circle_picker_close()}
    >
      <X class="size-4" />
    </Dialog.Close>
  </div>

  {@render picker(true)}
{/snippet}

{#snippet picker(phone: boolean)}
  <Command.Root
    loop
    shouldFilter={false}
    label={m.composer_circle_select_label()}
    value={selectedCircle ? itemValue(selectedCircle) : ""}
    class="w-full bg-transparent text-primary outline-none"
  >
    <Command.Input
      bind:ref={searchRef}
      bind:value={query}
      placeholder={m.composer_circle_picker_search()}
      class="h-10 md:text-[13px]"
    />
    <Command.List class={phone ? "max-h-44 px-3 pb-3 pt-1" : "max-h-72 p-0 pt-1"}>
      <Command.Empty
        class={phone ? "px-1 py-2 text-sm text-muted-foreground" : "p-4 text-sm text-muted-foreground"}
      >
        {needle ? m.common_feedback_no_matches_for({ query: query.trim() }) : emptyMessage}
      </Command.Empty>
      {#each shownTeams as team (team.id)}
        <Command.Item
          value={itemValue(team)}
          class={phone ? "gap-2 rounded-xl px-1 py-2 text-base" : "gap-2 rounded-lg px-2.5 py-1.5"}
          onSelect={() => selectCircle(team.id)}
        >
          <span>{team.emoji ?? "#"}</span>
          <span class={cn("min-w-0 truncate font-medium", phone ? "flex-1" : "max-w-60")}>
            {team.name}
          </span>
          {#if team.id === selectedCircleId}
            <Check class={cn("ml-auto size-4", phone ? "text-primary" : "text-muted-foreground")} />
          {/if}
        </Command.Item>
      {/each}
    </Command.List>
  </Command.Root>
{/snippet}
