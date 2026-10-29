<script lang="ts">
  import type { Editor } from "@tiptap/core";
  import type { StoryRunBarRun } from "./runBarState";
  import type { StoryRunBarPosition } from "./storyRunBarLayout";
  import { m } from "@reintersect/copy/messages";
  import { useStoryEditorAdapter } from "@reintersect/tiptap-svelte";
  import { mutators } from "@reintersect/zero";
  import { Array, Option } from "effect";
  import { onDestroy, untrack } from "svelte";
  import { useZeroMutation } from "$lib/components/zero";
  import { storyRunBarNextExpiry, storyRunBarViews, storyRunsLeftBehind } from "./runBarState";
  import StoryRunBarItem from "./StoryRunBarItem.svelte";
  import { storyCaretBlockIds, storyRunBarPositions } from "./storyRunBarLayout";

  interface Props {
    editor: Editor | null;
    runs: ReadonlyArray<StoryRunBarRun>;
  }

  const { editor, runs }: Props = $props();

  const adapter = useStoryEditorAdapter();

  let clock = $state(Date.now());
  let layer = $state.raw<HTMLElement | null>(null);
  let positions = $state.raw<ReadonlyMap<string, StoryRunBarPosition>>(new Map());

  const settle = useZeroMutation(() => ({ mutator: mutators.stories.settleRun }));

  const views = $derived(storyRunBarViews({ runs, now: clock }));
  const agent = $derived(adapter?.agentNoun.title ?? m.common_labels_reintersect());

  const settleRuns = (runIds: ReadonlyArray<string>) => {
    for (const runId of runIds) void settle.mutate({ runId });
  };

  const measure = () => {
    if (editor === null || editor.isDestroyed || layer === null) {
      positions = new Map();
      return;
    }

    positions = storyRunBarPositions({ editor, layer, views });
  };

  $effect(() => {
    const current = editor;
    const element = layer;
    const shown = views.length > 0;

    if (current === null || element === null || !shown) return;

    const scheduled = { pending: false };
    const schedule = () => {
      if (scheduled.pending) return;

      scheduled.pending = true;
      queueMicrotask(() => {
        scheduled.pending = false;
        measure();
      });
    };
    const observer = new ResizeObserver(schedule);

    untrack(measure);
    observer.observe(element);
    current.on("transaction", schedule);
    window.addEventListener("resize", schedule, { passive: true });

    return () => {
      observer.disconnect();
      current.off("transaction", schedule);
      window.removeEventListener("resize", schedule);
    };
  });

  $effect(() => {
    const current = editor;
    if (current === null || current.isDestroyed) return;

    const { dom } = current.view;
    const onbeforeinput = () =>
      settleRuns(
        storyRunsLeftBehind({
          views: untrack(() => views),
          caretBlockIds: storyCaretBlockIds(current.state.selection.$from),
        }),
      );

    dom.addEventListener("beforeinput", onbeforeinput);

    return () => dom.removeEventListener("beforeinput", onbeforeinput);
  });

  $effect(() => {
    const next = storyRunBarNextExpiry(views);
    if (Option.isNone(next)) return;

    const timer = setTimeout(
      () => {
        const now = Date.now();

        settleRuns(
          Array.filterMap(
            untrack(() => views),
            ({ runId, expiresAt }) => (expiresAt <= now ? Option.some(runId) : Option.none()),
          ),
        );
        clock = now;
      },
      Math.max(0, next.value - Date.now()),
    );

    return () => clearTimeout(timer);
  });

  onDestroy(() =>
    settleRuns(
      Array.map(
        untrack(() => views),
        ({ runId }) => runId,
      ),
    ),
  );
</script>

<div class="pointer-events-none absolute inset-0" bind:this={layer} data-story-run-bars="">
  {#each views as view (view.runId)}
    {@const position = positions.get(view.runId)}
    {#if position}
      <StoryRunBarItem {view} {position} {agent} />
    {/if}
  {/each}
</div>
