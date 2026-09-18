<script lang="ts">
  import { Tooltip } from "@reintersect/ui";
  import { setContext } from "svelte";
  import { ZERO_CONTEXT_KEY } from "$lib/components/zero";
  import StartedFromChip from "./StartedFromChip.svelte";

  interface Props {
    state?: "populated" | "loading" | "error" | "empty";
    title?: string;
  }

  const { state = "populated", title = "Review the launch plan" }: Props = $props();

  setContext(ZERO_CONTEXT_KEY, {
    clientID: "storybook",
    context: { memberId: "member-story", orgId: "organization-story", userId: "user-story" },
    current: {},
    destroyView: () => undefined,
    materialize: () => ({
      get current() {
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
      },
      get details() {
        if (state === "loading") return { type: "unknown" };
        if (state === "error")
          return { type: "error", error: { name: "QueryError", message: "Unavailable" } };

        return { type: "complete" };
      },
      destroy: () => undefined,
      updateTTL: () => undefined,
    }),
  });
</script>

<div class="bg-background text-foreground p-4">
  <Tooltip.Provider>
    <StartedFromChip postId="post-story" />
  </Tooltip.Provider>
</div>
