<script lang="ts">
  import type { ZeroMutationErrorReporter } from "@reintersect/zero-svelte";
  import type { Snippet } from "svelte";
  import type {
    SlackImportHistoryRow,
    SlackImportLatestRow,
  } from "$lib/components/slackImport/types";
  import { QueryClient, setQueryClientContext } from "@tanstack/svelte-query";
  import { setContext } from "svelte";
  import { COMPLETE, ERRORED, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import {
    type SlackImportActions,
    useSlackImportActions,
  } from "$lib/components/slackImport/slackImportActions.svelte";

  type StoryZeroState = "loading" | "error" | "ready";

  interface Props {
    latest?: SlackImportLatestRow | null;
    history?: ReadonlyArray<SlackImportHistoryRow>;
    zero?: StoryZeroState;
    width?: "page" | "phone";
    children: Snippet<[SlackImportActions]>;
  }

  const { latest = null, history = [], zero = "ready", width = "page", children }: Props = $props();

  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });

  const details = () => {
    if (zero === "loading") return UNKNOWN;
    if (zero === "error") return ERRORED;

    return COMPLETE;
  };

  setQueryClientContext(queryClient);
  setContext<ZeroMutationErrorReporter>(Symbol.for("zero-mutation-reporter"), () => undefined);
  setStoryZero((queryName) => {
    const ready = zero === "ready";

    if (queryName === "slackImports.history") {
      return { current: ready ? history : [], details: details() };
    }

    return { current: ready ? (latest ?? undefined) : undefined, details: details() };
  });

  const actions = useSlackImportActions();
</script>

<div
  class={width === "phone"
    ? "w-[375px] bg-background p-4 text-foreground"
    : "w-full max-w-[704px] bg-background p-4 text-foreground"}
>
  {@render children(actions)}
</div>
