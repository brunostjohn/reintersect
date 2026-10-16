<script lang="ts">
  import type { IntegrationBlockAttrs } from "@reintersect/tiptap/isomorphic";
  import { m } from "@reintersect/copy/messages";
  import { provideContentMutations } from "@reintersect/tiptap-svelte";
  import { IntegrationBlockNode } from "@reintersect/tiptap-svelte/integrationBlocks";

  interface Props {
    attrs: IntegrationBlockAttrs;
  }

  const { attrs }: Props = $props();

  provideContentMutations(() => false);
</script>

<figure
  class="m-0 min-w-0 [&_[data-type=uiBlock]]:my-0"
  aria-label={m.agent_approvals_app_try_answer_label()}
>
  <IntegrationBlockNode {attrs} />
</figure>
