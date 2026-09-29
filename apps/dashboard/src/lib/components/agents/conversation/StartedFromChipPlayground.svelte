<script lang="ts">
  import { Tooltip } from "@reintersect/ui";
  import { setStoryZero } from "$lib/components/agents/storyZero";
  import StartedFromChip from "./StartedFromChip.svelte";

  interface Props {
    state?: "populated" | "loading" | "error" | "empty";
    title?: string;
    replyId?: string;
  }

  const { state = "populated", title = "Review the launch plan", replyId }: Props = $props();

  const posts = () => {
    if (state !== "populated") return [];

    return [
      {
        id: "post-story",
        title: {
          type: "doc",
          content: [{ type: "paragraph", content: [{ type: "text", text: title }] }],
        },
        team: { slug: "product" },
      },
    ];
  };

  const details = () => {
    if (state === "loading") return { type: "unknown" };
    if (state === "error")
      return { type: "error", error: { name: "QueryError", message: "Unavailable" } };

    return { type: "complete" };
  };

  setStoryZero(() => ({ current: posts(), details: details() }));
</script>

<div class="bg-background text-foreground p-4">
  <Tooltip.Provider>
    <StartedFromChip postId="post-story" {replyId} />
  </Tooltip.Provider>
</div>
