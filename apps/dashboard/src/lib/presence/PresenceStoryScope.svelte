<script lang="ts">
  import type { MemberPresence } from "@reintersect/effect/schema";
  import type { Snippet } from "svelte";
  import { setPresenceContext } from "./context";

  interface Props {
    presence: MemberPresence;
    children: Snippet;
  }

  const { presence, children }: Props = $props();

  setPresenceContext({
    isOnline: () => presence === "online",
    presenceOf: () => presence,
  });
</script>

{@render children()}
