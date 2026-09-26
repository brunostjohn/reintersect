<script lang="ts">
  import type { StoryMutationRequest } from "./TextReactionStoryProviders.svelte";
  import type { TeamReactionRow } from "./types.ts";
  import TextReactionPlaygroundBody from "./TextReactionPlaygroundBody.svelte";
  import TextReactionStoryProviders from "./TextReactionStoryProviders.svelte";
  import { storyReaction } from "./textReactionStoryFixtures.ts";

  interface Props {
    reactions?: readonly TeamReactionRow[];
    open?: boolean;
    tap?: boolean;
    failMutations?: boolean;
    dense?: boolean;
  }

  const {
    reactions: initialReactions = [],
    open = false,
    tap = false,
    failMutations = false,
    dense = false,
  }: Props = $props();

  let reactions = $derived([...initialReactions]);

  const applyMutation = ({ mutator, args }: StoryMutationRequest) => {
    if (mutator.mutatorName.endsWith(".create")) {
      reactions = [
        ...reactions,
        {
          ...storyReaction({ id: args.id, person: "sam", emoji: args.emoji ?? "👍" }),
          anchor: args.anchor,
        },
      ];
      return;
    }

    reactions = reactions.filter(({ id }) => id !== args.id);
  };
</script>

<TextReactionStoryProviders {failMutations} onMutate={applyMutation}>
  <div class="min-h-80 w-full max-w-xl bg-background px-4 pb-6 pt-28 text-foreground">
    <TextReactionPlaygroundBody {reactions} {open} {tap} {dense} />
  </div>
</TextReactionStoryProviders>
