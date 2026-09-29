<script lang="ts">
  import type { ReactionActorUser } from "./reactionActors";
  import { cn, ReintersectMarkAvatar } from "@reintersect/ui";
  import AvatarWrapper from "$lib/components/ui/AvatarWrapper.svelte";
  import { isCircleAgentReactionActor } from "./reactionActors";

  interface Props {
    actorId?: string;
    memberId?: string;
    user?: ReactionActorUser | null;
    sizes: string;
    class?: string;
  }

  const { actorId, memberId, user, sizes, class: className }: Props = $props();
</script>

{#if isCircleAgentReactionActor({ actorId })}
  <ReintersectMarkAvatar class={cn("ring-1 ring-black/10 dark:ring-white/15", className)} />
{:else}
  <AvatarWrapper {sizes} {memberId} {user} class={className} />
{/if}
