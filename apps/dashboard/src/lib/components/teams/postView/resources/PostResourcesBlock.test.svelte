<script lang="ts">
  import type { ComponentProps } from "svelte";
  import { setIsPhoneContext } from "@reintersect/ui";
  import PostResourcesBlock from "./PostResourcesBlock.svelte";

  const props: ComponentProps<typeof PostResourcesBlock> = $props();

  setIsPhoneContext();
</script>

<PostResourcesBlock {...props} />
