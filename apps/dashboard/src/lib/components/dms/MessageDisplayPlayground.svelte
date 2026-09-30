<script lang="ts">
  import { Tooltip } from "@reintersect/ui";
  import { setContext } from "svelte";
  import { COMPLETE, ERRORED, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import MessageDisplay from "./MessageDisplay.svelte";

  interface Props {
    state?: "loading" | "error" | "empty" | "populated";
  }

  const { state = "populated" }: Props = $props();

  const messages = Array.from({ length: 16 }, (_, index) => ({
    id: `message-${index}`,
    createdAt: Date.now() - (16 - index) * 60_000,
    updatedAt: Date.now() - (16 - index) * 60_000,
    editedAt: null,
    fromMemberId: "member-alex",
    toMemberId: "member-story",
    fromMember: {
      id: "member-alex",
      user: { firstName: "Alex", lastName: "Morgan", image: null, imageTransformedAt: null },
    },
    toMember: {
      id: "member-story",
      user: { firstName: "Sam", lastName: "Rivera", image: null, imageTransformedAt: null },
    },
    content: {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: `Message ${index + 1}` }] }],
    },
    reactions: [],
  }));

  setContext(AUTH_CTX_KEY, { memberId: "member-story" });
  setStoryZero(
    (queryName) => {
      if (queryName === "people.conversation") {
        return { current: { unreadCount: 0 }, details: COMPLETE };
      }
      if (state === "loading") return { current: [], details: UNKNOWN };
      if (state === "error") return { current: [], details: ERRORED };
      return { current: state === "empty" ? [] : messages, details: COMPLETE };
    },
    async () => undefined,
  );
</script>

<Tooltip.Provider>
  <div class="h-[500px] w-full bg-background text-foreground">
    <MessageDisplay
      id="member-alex"
      name="Alex"
      createReaction={() => undefined}
      removeReaction={() => undefined}
    />
  </div>
</Tooltip.Provider>
