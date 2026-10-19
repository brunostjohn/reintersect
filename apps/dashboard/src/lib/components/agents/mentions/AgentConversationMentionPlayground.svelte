<script lang="ts">
  import { setIsPhoneContext } from "@reintersect/ui";
  import { ZERO_CONTEXT_KEY } from "@reintersect/zero-svelte";
  import { setContext } from "svelte";
  import { provideZeroMentionData } from "$lib/components/editor/adapters/mentionData";
  import {
    STORY_COMPLETE,
    STORY_ERRORED,
    STORY_UNKNOWN,
    STORY_ZERO_SESSION,
  } from "$lib/components/zero/storyZero";
  import AgentMention from "./AgentMention.svelte";

  interface Props {
    state:
      | "agent"
      | "untitled"
      | "post"
      | "loading"
      | "error"
      | "post-error"
      | "resolver-errors"
      | "empty";
  }

  const { state }: Props = $props();

  const post = {
    id: "post-story",
    title: {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "Release plan" }] }],
    },
    team: { id: "team-story", name: "Product", slug: "product", emoji: "🚀" },
  };
  const agent = $derived({
    id: "agent-story",
    title: state === "untitled" ? null : "Feature map",
    messages: [],
    member: null,
  });
  const details = $derived(
    {
      agent: STORY_COMPLETE,
      untitled: STORY_COMPLETE,
      post: STORY_COMPLETE,
      loading: STORY_UNKNOWN,
      error: STORY_ERRORED,
      "post-error": STORY_ERRORED,
      "resolver-errors": STORY_ERRORED,
      empty: STORY_COMPLETE,
    }[state],
  );

  setContext(ZERO_CONTEXT_KEY, {
    clientID: "storybook",
    context: STORY_ZERO_SESSION,
    current: { preload: () => ({ complete: Promise.resolve(), cleanup: () => undefined }) },
    destroyView: () => undefined,
    materialize: (...args: [unknown, unknown, unknown, unknown, string]) => ({
      get current() {
        if ((state === "agent" || state === "untitled") && args[4] === "ai.conversation")
          return agent;
        if (state === "post" && args[4].startsWith("posts.")) return post;
        return undefined;
      },
      get details() {
        if (state === "error" && args[4].startsWith("posts.")) return STORY_COMPLETE;
        if (state === "post-error" && args[4] === "ai.conversation") return STORY_COMPLETE;
        if (state === "resolver-errors" && args[4] === "posts.reference") return STORY_COMPLETE;
        return details;
      },
      destroy: () => undefined,
      updateTTL: () => undefined,
    }),
  });
  provideZeroMentionData();
  setIsPhoneContext();
</script>

<AgentMention props={{ type: "conversation", id: state === "post" ? post.id : agent.id }} />
