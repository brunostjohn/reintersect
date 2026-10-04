<script lang="ts">
  import type { ZeroMutationErrorReporter } from "@reintersect/zero-svelte";
  import type { Snippet } from "svelte";
  import type { ChatImportPersonRow, ChatImportRow } from "$lib/components/chatImport/types";
  import { QueryClient, setQueryClientContext } from "@tanstack/svelte-query";
  import { setContext, untrack } from "svelte";
  import { COMPLETE, ERRORED, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import {
    type ChatImportActions,
    useChatImportActions,
  } from "$lib/components/chatImport/chatImportActions.svelte";
  import {
    type ChatImportState,
    useChatImport,
  } from "$lib/components/chatImport/useChatImport.svelte";

  type StoryZeroState = "loading" | "error" | "ready";

  interface Props {
    row?: ChatImportRow | null;
    people?: ReadonlyArray<ChatImportPersonRow>;
    zero?: StoryZeroState;
    paid?: boolean;
    seed?: (client: QueryClient) => void;
    children: Snippet<[ChatImportState, ChatImportActions]>;
  }

  const { row = null, people = [], zero = "ready", paid = true, seed, children }: Props = $props();

  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });

  const details = () => {
    if (zero === "loading") return UNKNOWN;
    if (zero === "error") return ERRORED;

    return COMPLETE;
  };

  setQueryClientContext(queryClient);
  setContext<ZeroMutationErrorReporter>(Symbol.for("zero-mutation-reporter"), () => undefined);
  setContext("onboardingFlow", {
    canAdvance: true,
    fromSettings: false,
    continue: () => Promise.resolve(),
    skip: () => Promise.resolve(),
    back: () => undefined,
  });
  setStoryZero((queryName) => {
    if (queryName === "chatImports.people") return { current: people, details: details() };
    if (queryName === "orgs.subscriptions") {
      return { current: paid ? { status: "active" } : undefined, details: details() };
    }

    return { current: zero === "ready" ? row : undefined, details: details() };
  });
  untrack(() => seed?.(queryClient));

  const importState = useChatImport();
  const actions = useChatImportActions();
</script>

<div class="w-full max-w-xl bg-background p-4 text-foreground">
  {@render children(importState, actions)}
</div>
