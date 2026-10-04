<script lang="ts">
  import { createId } from "@paralleldrive/cuid2";
  import { mutators } from "@reintersect/zero";
  import { analytics } from "$lib/analytics";
  import { useCircleWritable } from "$lib/components/connect/circleWritable.svelte";
  import ReactionChip from "$lib/components/reactions/ReactionChip.svelte";
  import ReactionGroupScope from "$lib/components/reactions/ReactionGroupScope.svelte";
  import {
    groupReactionActors,
    type TeamReactionActorSource,
    teamReactionActor,
  } from "$lib/components/reactions/reactionActors";
  import { useZero } from "$lib/components/zero";

  interface PostReactionSource {
    id: string;
    teamId: string;
    reactions: readonly TeamReactionActorSource[];
  }

  interface Props {
    post: PostReactionSource;
    live?: boolean;
  }

  const { post, live = true }: Props = $props();

  const z = useZero();
  const circleWritable = useCircleWritable();

  const reactMutate = (emoji: string) => {
    analytics.capture("post_reaction_selected", {
      action: "add",
      target_circle_id: post.teamId,
      emoji,
      post_id: post.id,
      source: "reaction_chip",
    });
    z.mutate(
      mutators.postReaction.create({
        emoji,
        postId: post.id,
        id: createId(),
        createdAt: Date.now(),
      }),
    );
  };

  const unreactMutate = (emoji: string) => {
    analytics.capture("post_reaction_selected", {
      action: "remove",
      target_circle_id: post.teamId,
      emoji,
      post_id: post.id,
      source: "reaction_chip",
    });
    z.mutate(mutators.postReaction.delete({ emoji, postId: post.id }));
  };

  const reactionGroups = $derived(groupReactionActors(post.reactions, teamReactionActor));
</script>

<ReactionGroupScope groups={reactionGroups}>
  {#each reactionGroups as { emoji, actors } (emoji)}
    <ReactionChip
      {emoji}
      {actors}
      {live}
      onReact={circleWritable.current ? reactMutate : undefined}
      onUnreact={circleWritable.current ? unreactMutate : undefined}
    />
  {/each}
</ReactionGroupScope>
