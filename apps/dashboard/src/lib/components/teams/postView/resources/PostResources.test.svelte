<script lang="ts">
  import { setIsPhoneContext } from "@reintersect/ui";
  import PostResources from "./PostResources.svelte";

  interface Props {
    postId: string;
  }

  const { postId }: Props = $props();

  setIsPhoneContext();
</script>

<PostResources {postId} />
