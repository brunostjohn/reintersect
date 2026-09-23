<script lang="ts">
  import { setContext, untrack } from "svelte";
  import { COMPLETE, ERRORED, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import SharedAccessDialog from "./SharedAccessDialog.svelte";

  interface Props {
    state?: "populated" | "loading" | "error" | "empty";
    viewer?: "owner" | "guest";
  }

  const { state = "populated", viewer = "owner" }: Props = $props();

  const person = (firstName: string, lastName: string) => ({ firstName, lastName, image: null });

  const populated = {
    id: "conversation-story",
    title: "Plan the Q4 launch review",
    memberId: "member-owner",
    member: { id: "member-owner", user: person("Bruno", "St John") },
    sharedWithMembers: [
      {
        memberId: "member-ada",
        permission: "readWrite",
        member: { id: "member-ada", user: person("Ada", "Lovelace") },
      },
    ],
    sharedWithCircles: [
      {
        teamId: "circle-product",
        permission: "read",
        team: { emoji: "🚀", name: "Product" },
      },
    ],
  };

  const conversation = $derived.by(() => {
    if (state === "populated") return populated;
    if (state === "empty") return { ...populated, sharedWithMembers: [], sharedWithCircles: [] };

    return undefined;
  });
  const details = $derived.by(() => {
    if (state === "loading") return UNKNOWN;
    if (state === "error") return ERRORED;

    return COMPLETE;
  });

  const memberId = untrack(() => viewer) === "owner" ? "member-owner" : "member-ada";

  setContext(AUTH_CTX_KEY, { memberId });
  setStoryZero(() => ({ current: conversation, details }));
</script>

<div class="h-80 w-full bg-background text-foreground">
  <SharedAccessDialog conversationId={populated.id} open />
</div>
