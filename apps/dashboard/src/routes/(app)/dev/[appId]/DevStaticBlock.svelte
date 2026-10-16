<script lang="ts">
  import type { IntegrationBlockAttrs } from "@reintersect/tiptap/isomorphic";
  import { provideContentMutations } from "@reintersect/tiptap-svelte";
  import { IntegrationBlockNode } from "@reintersect/tiptap-svelte/integrationBlocks";

  interface Props {
    attrs: IntegrationBlockAttrs;
  }

  const { attrs }: Props = $props();

  provideContentMutations(() => false);
</script>

<IntegrationBlockNode {attrs} />
