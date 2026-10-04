<script lang="ts">
  import type { ZeroMutationErrorReporter } from "@reintersect/zero-svelte";
  import type { Snippet } from "svelte";
  import type {
    ChatImportHistoryRow,
    ChatImportLatestRow,
    ChatImportPersonRow,
  } from "$lib/components/chatImport/types";
  import { QueryClient, setQueryClientContext } from "@tanstack/svelte-query";
  import { setContext } from "svelte";
  import { COMPLETE, ERRORED, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import {
    type ChatImportActions,
    useChatImportActions,
  } from "$lib/components/chatImport/chatImportActions.svelte";

  type StoryZeroState = "loading" | "error" | "ready";

  interface Props {
    latest?: ChatImportLatestRow | null;
    history?: ReadonlyArray<ChatImportHistoryRow>;
    people?: ReadonlyArray<ChatImportPersonRow>;
    zero?: StoryZeroState;
    peopleZero?: StoryZeroState;
    width?: "page" | "phone";
    children: Snippet<[ChatImportActions]>;
  }

  const {
    latest = null,
    history = [],
    people = [],
    zero = "ready",
    peopleZero = "ready",
    width = "page",
    children,
  }: Props = $props();

  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });

  const details = (state: StoryZeroState) => {
    if (state === "loading") return UNKNOWN;
    if (state === "error") return ERRORED;

    return COMPLETE;
  };

  setQueryClientContext(queryClient);
  setContext<ZeroMutationErrorReporter>(Symbol.for("zero-mutation-reporter"), () => undefined);
  setStoryZero((queryName) => {
    if (queryName === "chatImports.people") {
      return { current: peopleZero === "ready" ? people : [], details: details(peopleZero) };
    }

    const ready = zero === "ready";

    if (queryName === "chatImports.history") {
      return { current: ready ? history : [], details: details(zero) };
    }

    return { current: ready ? (latest ?? undefined) : undefined, details: details(zero) };
  });

  const actions = useChatImportActions();
</script>

<div
  class={width === "phone"
    ? "w-full max-w-[375px] bg-background text-foreground"
    : "w-full max-w-[704px] bg-background p-4 text-foreground"}
>
  {@render children(actions)}
</div>
