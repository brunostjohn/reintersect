<script lang="ts">
  import type { MemberPresence } from "@reintersect/effect/schema";
  import type { ActorIdentity } from "$lib/identity/actorIdentity";
  import { setContext } from "svelte";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import { setPresenceContext } from "$lib/presence";
  import MemberHoverCard from "./MemberHoverCard.svelte";
  import { hoverCardMemberId } from "./memberCard";

  interface Props {
    identity: ActorIdentity;
    presence?: MemberPresence;
  }

  const { identity, presence = "online" }: Props = $props();

  setContext(AUTH_CTX_KEY, { memberId: "member-self", orgId: "org-test", userId: "user-self" });
  setPresenceContext({
    isOnline: () => presence === "online",
    presenceOf: () => presence,
  });
</script>

<p>
  <MemberHoverCard memberId={hoverCardMemberId(identity)}>{identity.name}</MemberHoverCard>
</p>
