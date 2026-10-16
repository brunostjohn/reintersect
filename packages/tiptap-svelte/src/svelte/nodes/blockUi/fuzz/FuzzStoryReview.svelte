<script lang="ts">
  import type { FuzzStoryMode, FuzzStoryTheme } from "./storyFuzz.ts";
  import { fuzzBlock } from "@reintersect/tiptap/isomorphic/blockUi/fixtures";
  import { Button, copyTextToClipboard, ToggleGroup } from "@reintersect/ui";
  import { Array } from "effect";
  import FuzzStoryReviewRow from "./FuzzStoryReviewRow.svelte";
  import {
    flaggedLines,
    flagKey,
    fuzzRows,
    REVIEW_SEEDS,
    readFlags,
    reviewRowCount,
    updateStoryArgs,
    writeFlags,
  } from "./storyFuzz.ts";
  import { useFuzzStoryTheme } from "./storyFuzzTheme.svelte.ts";

  interface Props {
    storyId: string;
    seed: number;
    page: number;
    mode: FuzzStoryMode;
    theme: FuzzStoryTheme;
  }

  const { storyId, seed, page, mode, theme }: Props = $props();

  const MODES: ReadonlyArray<{ value: FuzzStoryMode; label: string }> = [
    { value: "realistic", label: "Realistic" },
    { value: "chaos", label: "Chaos" },
    { value: "both", label: "Both" },
  ];
  const THEMES: ReadonlyArray<{ value: FuzzStoryTheme; label: string }> = [
    { value: "light", label: "Light" },
    { value: "dark", label: "Dark" },
  ];
  const CONTROL_CLASS = "h-8 px-2.5 text-[13px]";

  useFuzzStoryTheme(() => theme);

  let flags = $state<ReadonlyArray<string>>(readFlags());
  let copied = $state(false);

  const current = $derived(Math.max(1, Math.floor(Number(page) || 1)));
  const offset = $derived(Math.max(0, Math.floor(Number(seed) || 0)));
  const first = $derived(offset + (current - 1) * REVIEW_SEEDS);
  const last = $derived(first + REVIEW_SEEDS - 1);
  const rows = $derived(
    Array.map(fuzzRows({ start: first, count: reviewRowCount(mode), mode }), (row) => ({
      key: flagKey(row),
      block: fuzzBlock(row),
    })),
  );

  const setFlags = (next: ReadonlyArray<string>) => {
    flags = next;
    copied = false;
    writeFlags(next);
  };

  const setFlag = (key: string, flagged: boolean) =>
    setFlags(flagged ? Array.dedupe([...flags, key]) : Array.filter(flags, (flag) => flag !== key));

  const goTo = (target: number) => updateStoryArgs(storyId, { page: Math.max(1, target) });

  const copyFlagged = () => {
    void copyTextToClipboard(flaggedLines(flags)).then(
      () => (copied = true),
      () => (copied = false),
    );
  };

  const isTyping = (target: EventTarget | null) =>
    target instanceof HTMLElement &&
    target.closest("input, textarea, select, [contenteditable='true']") !== null;

  const onkeydown = (event: KeyboardEvent) => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
    if (isTyping(event.target)) return;
    if (event.key === "ArrowLeft" && current > 1) goTo(current - 1);
    if (event.key === "ArrowRight") goTo(current + 1);
  };
</script>

<svelte:window {onkeydown} />

<div
  data-fuzz-review
  data-fuzz-page="review:{mode}:{first}:{theme}"
  class={["min-h-screen bg-background text-foreground", theme === "dark" && "dark"]}
>
  <header
    class="sticky top-0 z-20 flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border/70 bg-background/95 px-4 py-2 backdrop-blur"
  >
    <div class="flex items-center gap-1.5">
      <Button
        variant="outline"
        size="sm"
        class={CONTROL_CLASS}
        disabled={current <= 1}
        onclick={() => goTo(current - 1)}
      >
        Previous
      </Button>
      <Button variant="outline" size="sm" class={CONTROL_CLASS} onclick={() => goTo(current + 1)}>
        Next
      </Button>
    </div>

    <p class="m-0 font-mono text-xs tabular-nums text-muted-foreground">
      Page {current} · seeds {first} to {last}
    </p>

    <ToggleGroup.Root
      type="single"
      variant="outline"
      size="sm"
      value={mode}
      onValueChange={(value) => {
        if (value) updateStoryArgs(storyId, { mode: value });
      }}
      aria-label="Mode"
      class="flex gap-1"
    >
      {#each MODES as option (option.value)}
        <ToggleGroup.Item value={option.value} class={CONTROL_CLASS}
          >{option.label}</ToggleGroup.Item
        >
      {/each}
    </ToggleGroup.Root>

    <ToggleGroup.Root
      type="single"
      variant="outline"
      size="sm"
      value={theme}
      onValueChange={(value) => {
        if (value) updateStoryArgs(storyId, { theme: value });
      }}
      aria-label="Theme"
      class="flex gap-1"
    >
      {#each THEMES as option (option.value)}
        <ToggleGroup.Item value={option.value} class={CONTROL_CLASS}
          >{option.label}</ToggleGroup.Item
        >
      {/each}
    </ToggleGroup.Root>

    <div class="ml-auto flex items-center gap-1.5">
      <span class="text-xs tabular-nums text-muted-foreground">{flags.length} flagged</span>
      <Button
        variant="ghost"
        size="sm"
        class={CONTROL_CLASS}
        disabled={flags.length === 0}
        onclick={copyFlagged}
      >
        {copied ? "Copied" : "Copy flagged"}
      </Button>
      <Button
        variant="ghost"
        size="sm"
        class={CONTROL_CLASS}
        disabled={flags.length === 0}
        onclick={() => setFlags([])}
      >
        Clear
      </Button>
    </div>
  </header>

  <ol class="m-0 flex list-none flex-col p-0">
    {#each rows as row (row.key)}
      <FuzzStoryReviewRow
        rowKey={row.key}
        block={row.block}
        flagged={flags.includes(row.key)}
        controlClass={CONTROL_CLASS}
        onFlag={(pressed) => setFlag(row.key, pressed)}
      />
    {/each}
  </ol>
</div>
