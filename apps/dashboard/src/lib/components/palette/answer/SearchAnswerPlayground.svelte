<script lang="ts">
  import type { Snippet } from "svelte";
  import { setMentionAdapter } from "@reintersect/tiptap-svelte";
  import { setIsPhoneContext } from "@reintersect/ui";
  import { ZERO_CONTEXT_KEY } from "@reintersect/zero-svelte";
  import { setContext } from "svelte";
  import {
    STORY_COMPLETE,
    STORY_ERRORED,
    STORY_UNKNOWN,
    STORY_ZERO_SESSION,
  } from "$lib/components/zero/storyZero";

  interface Props {
    children: Snippet;
    post?: { id: string; currentDecision?: unknown };
    dataState?: "ready" | "loading" | "error";
  }

  const { children, post, dataState = "ready" }: Props = $props();

  const details = $derived(
    { ready: STORY_COMPLETE, loading: STORY_UNKNOWN, error: STORY_ERRORED }[dataState],
  );
  setContext(ZERO_CONTEXT_KEY, {
    clientID: "storybook",
    context: STORY_ZERO_SESSION,
    current: { preload: () => ({ complete: Promise.resolve(), cleanup: () => undefined }) },
    destroyView: () => undefined,
    materialize: (...args: [unknown, unknown, unknown, unknown, string]) => ({
      get current() {
        if (dataState !== "ready") return undefined;
        return args[4] === "decisions.currentForPost" ? post?.currentDecision : post;
      },
      get details() {
        return details;
      },
      destroy: () => undefined,
      updateTTL: () => undefined,
    }),
  });
  setMentionAdapter({ search: () => Promise.resolve([]), imageResolver: () => undefined });
  setIsPhoneContext();
</script>

{@render children()}
