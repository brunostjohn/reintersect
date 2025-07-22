<script lang="ts">
  import { type InferOutput } from "$lib/backendClient";
  import { useSession } from "$lib/hooks";
  import MessageBoardPostReaction from "./MessageBoardPostReaction.svelte";

  interface Props {
    post: InferOutput["team"][":slug"]["infiniteMessageBoardPost"]["get"]["posts"][number] & {
      pending?: true;
    };
  }

  const { post }: Props = $props();

  const session = useSession();
</script>

<div class="flex items-center gap-2">
  {#each post.reactions as reaction (reaction.emoji)}
    <MessageBoardPostReaction {reaction} {session} />
  {/each}
</div>
