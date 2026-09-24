<script lang="ts">
  import { setContext } from "svelte";
  import { COMPLETE, setStoryZero } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import ShareConversationPopover from "./ShareConversationPopover.svelte";

  interface Props {
    shares?: "circle" | "circleAndMember" | "member" | "none";
  }

  const { shares = "circle" }: Props = $props();

  const person = (firstName: string, lastName: string) => ({ firstName, lastName, image: null });

  const circleGrant = {
    teamId: "circle-product",
    permission: "read",
    team: { emoji: "🦊", name: "Product" },
  };
  const memberGrant = {
    memberId: "member-ada",
    permission: "readWrite",
    member: { id: "member-ada", user: person("Ada", "Lovelace") },
  };

  const conversation = $derived({
    id: "conversation-story",
    title: "Plan the Q4 launch review",
    memberId: "member-story",
    member: { id: "member-story", user: person("Bruno", "St John") },
    sharedWithCircles: shares === "circle" || shares === "circleAndMember" ? [circleGrant] : [],
    sharedWithMembers: shares === "member" || shares === "circleAndMember" ? [memberGrant] : [],
  });

  setContext(AUTH_CTX_KEY, { memberId: "member-story" });
  setStoryZero(() => ({ current: conversation, details: COMPLETE }));
</script>

<div class="w-full bg-background text-foreground">
  <div class="flex h-12 items-center justify-end gap-1 border-b border-border/70 px-3">
    <ShareConversationPopover conversationId="conversation-story" />
  </div>
</div>
