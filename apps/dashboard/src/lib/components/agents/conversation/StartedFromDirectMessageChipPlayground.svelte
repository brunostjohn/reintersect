<script lang="ts">
  import { setContext } from "svelte";
  import { COMPLETE, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import StartedFromDirectMessageChip from "./StartedFromDirectMessageChip.svelte";

  const VIEWER_ID = "member-story";

  const PARTNER_ID = "member-partner";

  interface Props {
    state?: "populated" | "loading" | "empty";
    asker?: "viewer" | "partner";
    partnerName?: string;
    noteToSelf?: boolean;
  }

  const {
    state = "populated",
    asker = "viewer",
    partnerName = "Fabia",
    noteToSelf = false,
  }: Props = $props();

  const member = (id: string, firstName: string) => ({
    id,
    user: { id: `user-${id}`, firstName, lastName: "Story", image: null },
  });

  const message = () => {
    if (state !== "populated") return undefined;

    const viewer = member(VIEWER_ID, "Bruno");
    const partner = noteToSelf ? viewer : member(PARTNER_ID, partnerName);
    const [from, to] = asker === "viewer" ? [viewer, partner] : [partner, viewer];

    return {
      id: "message-story",
      fromMemberId: from.id,
      toMemberId: to.id,
      fromMember: from,
      toMember: to,
    };
  };

  setContext(AUTH_CTX_KEY, {
    memberId: VIEWER_ID,
    orgId: "organization-story",
    userId: "user-story",
  });
  setStoryZero(() => ({
    current: message(),
    details: state === "loading" ? UNKNOWN : COMPLETE,
  }));
</script>

<div class="bg-background text-foreground max-w-xs p-4">
  <StartedFromDirectMessageChip messageId="message-story" />
</div>
