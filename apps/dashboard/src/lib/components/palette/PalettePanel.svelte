<script lang="ts">
  import type { PaletteEngine } from "$lib/search/state.svelte";
  import type { SearchCategory, SearchCategoryDefinition, SearchResult } from "$lib/search/types";
  import type { SearchAnswerStore } from "./answer";
  import { m } from "@reintersect/copy/messages";
  import { Command, cn } from "@reintersect/ui";
  import { Debounced } from "runed";
  import { dialogHandoff } from "$lib/components/dialogHandoff.svelte";
  import { cycleCategory } from "$lib/search/categories";
  import { askRow } from "$lib/search/state.svelte";
  import { answerItemValues, SearchAnswerCard } from "./answer";
  import CategoryChips from "./CategoryChips.svelte";
  import PaletteInput from "./PaletteInput.svelte";
  import PaletteResults from "./PaletteResults.svelte";
  import { paletteState } from "./paletteState.svelte";

  interface Props {
    engine: PaletteEngine;
    categories: readonly SearchCategoryDefinition[];
    category: SearchCategory;
    agentsEnabled: boolean;
    askDisabled: boolean;
    answer: Pick<SearchAnswerStore, "answer" | "state" | "retry">;
    phone: boolean;
    onSelect: (result: SearchResult) => void;
  }

  const {
    engine,
    categories,
    category,
    agentsEnabled,
    askDisabled,
    answer,
    phone,
    onSelect,
  }: Props = $props();

  const query = $derived(paletteState.query.trim());
  const display = $derived(engine.display);
  const rows = $derived(display.rows);
  const selectable = $derived(
    rows.filter(({ result }) => !(result.kind === "askAgent" && askDisabled)),
  );
  const matchCount = $derived(rows.filter(({ result }) => result.kind !== "askAgent").length);
  const noMatches = $derived(
    (display.query.length > 0 || display.category !== "everything") &&
      matchCount === 0 &&
      !display.loading &&
      !display.unavailable,
  );

  let chosen = $state({ query: "", key: "" });
  let steering = $state(false);
  const answerItems = $derived(answerItemValues(answer));
  const highlighted = $derived.by(() => {
    if (chosen.query === query && answerItems.includes(chosen.key)) return chosen.key;
    if (engine.pinnedOrder !== null && selectable.some(({ result }) => result.key === chosen.key)) {
      return chosen.key;
    }

    return selectable[0]?.result.key ?? "";
  });

  const steer = () => {
    if (engine.pinnedOrder === null) {
      chosen = { query, key: highlighted };
      engine.markHighlightMoved();
    }

    steering = true;
    setTimeout(() => {
      steering = false;
    });
  };

  const setHighlighted = (value: string) => {
    if (steering) chosen = { query, key: value };
  };

  const announcement = $derived.by(() => {
    if (display.query.length === 0 || display.loading) return "";
    if (noMatches) return m.common_feedback_no_results_plain();

    return m.palette_announcement_results({ count: matchCount });
  });
  const debouncedAnnouncement = new Debounced(() => announcement, 300);

  const askAgent = () => {
    if (!agentsEnabled) return;

    onSelect(askRow(query));
  };

  const closePalette = () => {
    dialogHandoff.settle();
    paletteState.close();
  };

  const handleKeydown = (event: KeyboardEvent) => {
    const mod = event.metaKey || event.ctrlKey;

    if (event.key === "Tab") {
      event.preventDefault();
      paletteState.setCategory(cycleCategory(category, event.shiftKey ? -1 : 1, categories));
      return;
    }

    if (mod && event.key === "Enter") {
      event.preventDefault();
      askAgent();
      return;
    }

    if (mod && event.key.toLowerCase() === "k") {
      event.preventDefault();
      event.stopPropagation();
      paletteState.close();
      return;
    }

    if (event.key === "ArrowUp" || event.key === "ArrowDown") steer();
  };
</script>

<Command.Root
  shouldFilter={false}
  loop
  bind:value={() => highlighted, setHighlighted}
  onkeydown={handleKeydown}
  class={cn(
    "flex min-h-0 flex-col bg-primary-foreground text-primary",
    phone ? "h-full" : "max-h-[calc(88dvh-1rem)]",
  )}
>
  <PaletteInput loading={engine.loading} onClose={phone ? () => paletteState.close() : undefined} />
  <CategoryChips
    {categories}
    selected={category}
    onSelect={(next) => paletteState.setCategory(next)}
  />
  <SearchAnswerCard
    answer={answer.answer}
    {query}
    retry={answer.retry}
    state={answer.state}
    {phone}
    onOpen={closePalette}
    onPointerMove={steer}
  />
  <PaletteResults
    {rows}
    query={display.query}
    category={display.category}
    {noMatches}
    unavailable={display.unavailable}
    {agentsEnabled}
    {askDisabled}
    {onSelect}
    onPointerMove={steer}
    class={phone ? "max-h-none flex-1" : "max-h-[min(29rem,calc(100dvh-16rem))]"}
  />
  <p class="sr-only" aria-live="polite">{debouncedAnnouncement.current}</p>
</Command.Root>
